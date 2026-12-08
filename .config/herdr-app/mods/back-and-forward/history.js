// The history Back and Forward step through, without Herdr: main.js hands it what focused(),
// spaces() and the side panel say, so it runs under `node` (history.test.mjs).
//
// A step is a tab you looked at: { space, tab, pane, panel }. Switching tabs or spaces adds a step;
// focusing another pane or changing the side panel only updates the current one, so a step comes
// back to the pane and panel you left. `panel` is the side panel's child ("files", "changes",
// "search"), null when it was closed, and absent in a layout without one.

export const MAX_STEPS = 100;
export const MAX_RECENT = 100;
// A step runs space.select, tab.select and pane.focus in turn, and a render can land between them.
export const ARRIVAL_WINDOW_MS = 1000;

export const sameTab = (a, b) => a.space === b.space && a.tab === b.tab;

export function tabExists(step, available) {
  const space = available.find((s) => s.id === step.space);
  return Boolean(space && space.tabs.some((t) => t.id === step.tab));
}

/** An empty history. `recent` is the distinct spaces visited, most recent first. */
export function create() {
  return { steps: [], index: -1, recent: [], goingTo: null };
}

// Notes the pane and panel shown now on a step. A missing pane (a layout terminal block has the
// focus) keeps the last one; an unknown panel (no side panel in this layout) keeps the last one.
function remember(step, f, panel) {
  let changed = false;
  if (f.pane && step.pane !== f.pane) { step.pane = f.pane; changed = true; }
  if (panel !== undefined && step.panel !== panel) { step.panel = panel; changed = true; }
  return changed;
}

/** Follows where the focus is now (`f`: focused()). Returns whether anything kept changed. */
export function follow(h, f, panel, now) {
  if (!f?.space || !f.tab) return false;
  let changed = false;
  if (h.recent[0] !== f.space) {
    h.recent = [f.space, ...h.recent.filter((id) => id !== f.space)].slice(0, MAX_RECENT);
    changed = true;
  }
  if (h.goingTo !== null) {
    const target = h.steps[h.goingTo.index];
    if (target && sameTab(target, f)) {
      // Arrived. The panel is put back after the tab bar's own restore (main.js), so it isn't
      // read here: the one shown now is still the one we came from.
      h.goingTo = null;
      h.index = h.steps.indexOf(target);
      if (f.pane) target.pane = f.pane;
      return true;
    }
    if (target && now - h.goingTo.at < ARRIVAL_WINDOW_MS) return changed;
    h.goingTo = null;
  }
  const current = h.steps[h.index];
  if (current && sameTab(current, f)) return remember(current, f, panel) || changed;
  h.steps = h.steps.slice(0, h.index + 1);
  h.steps.push({ space: f.space, tab: f.tab, pane: f.pane ?? null, ...(panel !== undefined ? { panel } : {}) });
  if (h.steps.length > MAX_STEPS) h.steps.shift();
  h.index = h.steps.length - 1;
  return true;
}

// The nearest step in that direction whose tab still exists and isn't the one already shown.
// Closing the tab between two visits to another leaves those visits side by side in the history.
export function nextIndex(h, direction, available) {
  const from = h.goingTo?.index ?? h.index;
  const current = h.steps[from];
  for (let i = from + direction; i >= 0 && i < h.steps.length; i += direction) {
    const step = h.steps[i];
    if (tabExists(step, available) && !(current && sameTab(step, current))) return i;
  }
  return null;
}

/** Starts a step back (-1) or forward (1). Returns a copy of the destination, or null. The copy
 *  matters: renders between the selection commands may already update the step's pane. */
export function start(h, direction, available, now) {
  const i = nextIndex(h, direction, available);
  if (i === null) return null;
  h.goingTo = { index: i, at: now };
  return { ...h.steps[i] };
}

/** What is kept between starts: the steps, where you are in them and the recent spaces. */
export function save(h) {
  return JSON.stringify({ version: 1, steps: h.steps, index: h.index, recent: h.recent });
}

const isId = (v) => typeof v === "string" && v.length > 0;

/** A saved history, or an empty one when the text is missing or not one. Steps whose tab is
 *  closed stay: a machine may be offline while Herdr starts, and stepping skips them anyway. */
export function load(text) {
  const h = create();
  let saved;
  try { saved = JSON.parse(text ?? "null"); } catch { return h; }
  if (saved?.version !== 1) return h;
  const raw = Array.isArray(saved.steps) ? saved.steps : [];
  const kept = [];
  let index = -1;
  raw.forEach((s, i) => {
    if (!isId(s?.space) || !isId(s.tab)) return;
    const panel = s.panel === null || isId(s.panel) ? { panel: s.panel } : {};
    kept.push({ space: s.space, tab: s.tab, pane: isId(s.pane) ? s.pane : null, ...panel });
    if (i <= saved.index) index = kept.length - 1;
  });
  const drop = Math.max(0, kept.length - MAX_STEPS);
  h.steps = kept.slice(drop);
  h.index = h.steps.length ? Math.max(0, index - drop) : -1;
  if (Array.isArray(saved.recent)) h.recent = [...new Set(saved.recent.filter(isId))].slice(0, MAX_RECENT);
  return h;
}
