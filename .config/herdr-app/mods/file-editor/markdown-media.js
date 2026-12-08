import { dirname, resolve } from "path";
import { discard, format, markdownImageStamps, readMarkdownImage } from "./preview.js";

const documents = new WeakMap();
const running = new WeakMap();
const CONCURRENT_IMAGES = 2;
const MAX_IMAGES = 32;
const TIMEOUT_ERROR = "Image preview timed out";

function imagePath(folder, path) {
  if (!path || /[\0\r\n]/.test(path) || path.startsWith("/") || /^[a-z][a-z\d+.-]*:/i.test(path)) return null;
  return resolve(folder, path);
}

function unchanged(state) {
  return documents.get(state.doc) === state && state.machine === (state.doc.on ?? null)
    && state.folder === dirname(state.doc.path);
}

async function discardAll(dirs) {
  await Promise.all(dirs.map(dir => discard(dir)));
}

function nextEntry(state) {
  while (state.queueHead < state.queue.length) {
    const entry = state.queue[state.queueHead++];
    if (state.entries.get(entry.path) === entry) return entry;
  }
  state.queue = [];
  state.queueHead = 0;
  return null;
}

function pump(state, cx) {
  const doc = state.doc;
  while (unchanged(state) && (running.get(doc) ?? 0) < CONCURRENT_IMAGES) {
    const entry = nextEntry(state);
    if (!entry) break;
    running.set(doc, (running.get(doc) ?? 0) + 1);
    const active = () => unchanged(state) && state.entries.get(entry.path) === entry;
    const limit = state.machine ? 45000 : 20000;
    const deadline = performance.now() + limit;
    let timedOut = false;
    const expired = () => timedOut || performance.now() >= deadline;
    const current = () => active() && !expired();
    const timer = cx.timer.after(limit, cx => {
      timedOut = true;
      if (!active()) return;
      entry.error = TIMEOUT_ERROR;
      cx.notify();
    });
    const settled = new Promise(done => {
      // Let a copy already staging finish its cleanup when the owning pane closes.
      cx.spawn(async cx => {
        try {
          await cx.sleep(0);
          const media = current() ? await readMarkdownImage(state.folder, entry.path, state.machine, current, deadline) : null;
          if (current()) entry.media = media;
          else if (media?.dir) await discard(media.dir);
        } catch (error) {
          if (current()) entry.error = String(error?.message ?? error);
        } finally {
          timer.cancel();
          if (active() && !entry.media && expired()) entry.error = TIMEOUT_ERROR;
          running.set(doc, running.get(doc) - 1);
          done();
        }
      }, { owner: null });
    });
    cx.spawn(async cx => {
      await settled;
      await cx.sleep(0);
      const latest = documents.get(doc);
      if (!latest || !unchanged(latest)) return;
      cx.notify();
      pump(latest, cx);
    });
  }
}

function removeEntries(state, keep) {
  const dirs = [];
  for (const [absolute, entry] of state.entries) {
    if (keep.has(absolute)) continue;
    state.entries.delete(absolute);
    if (entry.media?.dir) dirs.push(entry.media.dir);
  }
  return dirs;
}

function checkSources(state, cx) {
  if (state.checking) return;
  state.checking = true;
  cx.spawn(async cx => {
    try {
      // If the draft or an explicit reload changes the list mid-check, read the new list.
      while (unchanged(state)) {
        const sources = state.sources, paths = [...sources];
        if (!paths.length) return;
        const keys = await markdownImageStamps(state.folder, paths, state.machine).catch(() => null);
        if (!unchanged(state)) return;
        if (state.sources !== sources) continue;
        const oldDirs = [];
        for (const [index, path] of paths.entries()) {
          const previous = state.entries.get(path);
          if (previous && (!keys || previous.key === keys[index])) continue;
          if (previous?.media?.dir) oldDirs.push(previous.media.dir);
          const entry = { path, key: keys?.[index], media: null, error: null };
          state.entries.set(path, entry);
          state.queue.push(entry);
        }
        pump(state, cx);
        if (oldDirs.length) cx.spawn(async () => { await discardAll(oldDirs); }, { owner: null });
        return;
      }
    } finally { state.checking = false; }
  });
}

export function prepareMedia(doc, paths, cx, mode) {
  const folder = dirname(doc.path);
  const machine = doc.on ?? null;
  let state = documents.get(doc);
  const clear = [];
  if (!state || state.folder !== folder || state.machine !== machine) {
    if (state) clear.push(...removeEntries(state, new Set()));
    state = { doc, folder, machine, sources: new Set(), entries: new Map(), queue: [], queueHead: 0 };
    documents.set(doc, state);
  }

  const references = new Map();
  for (const path of paths) {
    if (typeof path === "string") references.set(path, imagePath(folder, path));
  }
  const files = new Set([...references.values()].filter(path => path && format(path) === "image"));
  const sources = new Set([...files].slice(0, MAX_IMAGES));
  state.references = references;
  const changed = sources.size !== state.sources.size || [...sources].some(path => !state.sources.has(path));
  if (changed || mode === "reload") {
    clear.push(...removeEntries(state, mode === "reload" ? new Set() : sources));
    state.sources = sources;
  }
  if (clear.length) cx.spawn(async cx => { await cx.sleep(0); await discardAll(clear); }, { owner: null });
  if (changed || mode) checkSources(state, cx);
}

export function mediaFor(doc, path) {
  const state = documents.get(doc);
  if (!state || !unchanged(state) || !state.references.has(path)) return null;
  const absolute = state.references.get(path);
  if (!absolute) return { error: "Use a path relative to this document for inline images.", retryable: false };
  if (format(absolute) !== "image") return { error: "Only raster files can be previewed inline.", retryable: false };
  const entry = state.entries.get(absolute);
  if (!state.sources.has(absolute)) return { error: `Only the first ${MAX_IMAGES} distinct images are loaded inline.`, retryable: false };
  if (!entry) return null;
  if (entry.error) return { error: entry.error, retryable: true };
  if (!entry.media) return null;
  const { asset, width, height, displayWidth, displayHeight } = entry.media;
  return { asset, width, height, displayWidth, displayHeight };
}

export function retryMedia(doc, path, cx) {
  const state = documents.get(doc);
  if (!state || !unchanged(state)) return;
  const entry = state.entries.get(state.references.get(path));
  if (!entry?.error) return;
  const retry = { ...entry, media: null, error: null };
  state.entries.set(retry.path, retry);
  state.queue.push(retry);
  pump(state, cx);
}

export async function closeMedia(doc, renderContext) {
  const state = documents.get(doc);
  if (!state) return;
  documents.delete(doc);
  state.queue = [];
  state.references.clear();
  const dirs = removeEntries(state, new Set());
  if (!dirs.length) return;
  if (renderContext) {
    // Capture the old directories now. A later preview can own this document again.
    renderContext.spawn(async cx => { await cx.sleep(0); await discardAll(dirs); }, { owner: null });
  } else {
    await discardAll(dirs);
  }
}
