import test from "node:test";
import assert from "node:assert/strict";
import { tabLabels } from "./edit.js";
import { events, view } from "../../../../docs/tests/mod-view.mjs";

test("tab labels add just enough of each path, including the machine for identical paths", () => {
  const paths = ["/x/a/src/index.js", "/x/b/src/index.js", "/lib/index.js", "/lib/index.js", "/x/unique.md"];
  const docs = paths.map((path, id) => ({ path, id, name: path.split("/").pop(), on: id === 3 ? "host" : null }));
  const labels = tabLabels(docs);
  assert.deepEqual([...labels.values()], ["a/src/index.js", "b/src/index.js", "this computer: lib/index.js", "host: lib/index.js"]);
  assert.equal(tabLabels([docs[0], docs[4]]).size, 0);
});

// Hold the disk reads so another open can arrive while the first file is loading.
function editorTabs(host = {}) {
  const storage = new Map(), notes = [], left = [];
  const editor = view(new URL("./main.js", import.meta.url), {
    ...host,
    localStorage: { setItem: (k, v) => storage.set(k, v), getItem: k => storage.get(k) },
    previews: { format: path => (path.endsWith(".md") ? "markdown" : null), binary: () => false, discard() {} },
    InputState: { new: () => ({ on() {}, release() {}, value: () => "" }) },
    edit: { markdownLinks: () => null },
    settings: () => ({ zoom: 1 }),
    notify: note => notes.push(note.title),
  });
  const cx = { notify() {}, spawn() {}, timer: { after() {} } };
  Object.assign(editor, { docs: [], serial: 0, closing: null, split: null, look() {}, head() {}, focus() {}, leave() { left.push(true); } });
  editor.sides = [editor.newSide()];
  editor.cur = editor.sides[0];
  const open = (path, temporary = false, on = null) => {
    editor.load({ path, temporary, on }, cx);
    return editor.doc();
  };
  // The names of each side's tabs, the shown one in brackets.
  const strips = () => editor.sides.map(side => editor.of(side).map(d => (d.of ? "page:" : "") + (editor.shown(d) ? `[${d.name}]` : d.name)).join(" "));
  return { editor, cx, open, storage, notes, left, strips };
}

test("single clicks reuse the preview's position and a permanent open keeps the same file tab", () => {
  const { editor, open } = editorTabs();
  const first = open("first", true);
  const permanent = open("permanent");
  assert.equal(open("permanent", true), permanent);
  assert.equal(permanent.temporary, false);
  const second = open("first", true, "remote");
  assert.deepEqual([...editor.docs], [second, permanent]);
  assert.equal(editor.docs.includes(first), false);
  assert.equal(open("first", false, "remote"), second);
  assert.equal(second.temporary, false);
  assert.equal(second.pinned, false);
  const third = open("third", true);
  assert.deepEqual([...editor.docs], [second, permanent, third]);
});

test("editing keeps a preview even after undo or when the next click beats the change callback", () => {
  const { editor, cx, open } = editorTabs();
  const first = open("first", true);
  let value = "typed";
  first.base = first.text = "";
  first.state = { value: () => value };
  editor.changed(first, cx);
  assert.equal(first.temporary, false);
  value = "";
  editor.changed(first, cx);
  assert.equal(first.dirty, false);
  const next = open("next", true);
  next.state = { value: () => "pending edit" };
  const last = open("last", true);
  assert.deepEqual([...editor.docs], [first, next, last]);
  assert.equal(next.text, "pending edit");
  assert.equal(next.temporary, false);
});

test("restoring a preview keeps older tabs and drafts permanent, and pinning keeps the preview", () => {
  const { editor, open, cx, storage } = editorTabs();
  storage.set("state", JSON.stringify({ open: [
    { path: "legacy" }, { path: "draft", draft: "edited", base: "", temporary: true },
    { path: "preview", temporary: true },
  ] }));
  editor.restore(cx);
  const [legacy, draft, preview] = editor.docs;
  assert.equal(legacy.temporary, false);
  assert.equal(draft.temporary, false);
  assert.equal(draft.dirty, true);
  assert.equal(preview.temporary, true);
  editor.tabAction("toggle-pin", preview, cx);
  editor.tabAction("toggle-pin", preview, cx);
  assert.equal(preview.temporary, false);
  open("another", true);
  const kept = JSON.parse(storage.get("state")).open;
  assert.deepEqual(kept.filter(file => file.temporary).map(file => file.path), ["another"]);
  assert.equal(kept.find(file => file.path === "draft").draft, "edited");
  assert.equal(kept.length, 4);
});

test("a tab goes to a second side and back, and a side left empty goes", () => {
  const { editor, cx, open, notes, strips } = editorTabs();
  const a = open("a");
  editor.command("split-right", cx);
  assert.deepEqual(strips(), ["[a]"]);
  assert.deepEqual(notes, ["Open another file first"]);
  const b = open("b"), c = open("c");
  editor.tabAction("split-down", b, cx);
  assert.deepEqual(strips(), ["a [c]", "[b]"]);
  assert.equal(editor.split.dir, "down");
  assert.equal(editor.cur, b.side);
  // A file opened now goes where the keyboard is, and one already open is shown where it is.
  open("d");
  open("a");
  assert.deepEqual(strips(), ["[a] c", "b [d]"]);
  assert.equal(editor.cur, a.side);
  editor.command("rotate", cx);
  assert.equal(editor.split.dir, "right");
  // With two sides the same action sends the tab across; pinned tabs stay first there.
  editor.tabAction("toggle-pin", c, cx);
  editor.tabAction("split-right", c, cx);
  assert.deepEqual(strips(), ["[a]", "[c] b d"]);
  editor.tabAction("split-right", a, cx);
  assert.deepEqual(strips(), ["c b d [a]"]);
  assert.equal(editor.split, null);
  assert.equal(editor.sides.length, 1);
});

test("closing acts on the tab's own side, and the last tab of a side takes the side with it", () => {
  const { editor, cx, open, left, strips } = editorTabs();
  const a = open("a"), b = open("b"), c = open("c"), d = open("d");
  editor.tabAction("split-right", c, cx);
  editor.tabAction("split-right", d, cx);
  assert.deepEqual(strips(), ["a [b]", "c [d]"]);
  editor.tabAction("close-others", a, cx);
  assert.deepEqual(strips(), ["[a]", "c [d]"]);
  editor.tabAction("close", d, cx);
  assert.deepEqual(strips(), ["[a]", "[c]"]);
  editor.tabAction("close-all", c, cx);
  assert.deepEqual(strips(), ["[a]"]);
  assert.equal(editor.cur, a.side);
  assert.equal(left.length, 0);
  editor.tabAction("close", a, cx);
  assert.equal(left.length, 1);
  assert.deepEqual(strips(), [""]);
  assert.equal(b.side, a.side);
});

test("a file asked for aside opens on the other side, which is made for it", () => {
  const { editor, cx, strips } = editorTabs();
  const aside = path => editor.load({ path, on: null, aside: true }, cx);
  aside("a");
  assert.deepEqual(strips(), ["[a]"]);
  aside("b");
  assert.deepEqual(strips(), ["[a]", "[b]"]);
  aside("c");
  // The keyboard is on the second side: aside from there is the first.
  assert.deepEqual(strips(), ["a [c]", "[b]"]);
  // One open already is shown where it is, so the second request of a double click moves nothing.
  aside("d");
  aside("d");
  assert.deepEqual(strips(), ["a [c]", "b [d]"]);
  aside("a");
  assert.deepEqual(strips(), ["[a] c", "b [d]"]);
  assert.equal(editor.cur, editor.sides[0]);
});

test("the two sides come back after a restart, with what each showed", () => {
  const { editor, cx, open, storage } = editorTabs();
  open("a"); open("b"); const c = open("c");
  editor.tabAction("split-down", c, cx);
  open("d");
  editor.split.ratio = 0.3;
  editor.show(editor.docs.find(d => d.name === "a"), cx);
  editor.store();
  const next = editorTabs();
  next.storage.set("state", storage.get("state"));
  next.editor.restore(next.cx);
  assert.deepEqual(next.strips(), ["[a] b", "c [d]"]);
  assert.deepEqual({ ...next.editor.split }, { dir: "down", ratio: 0.3 });
  assert.equal(next.editor.cur, next.editor.sides[0]);
  // A store written before there were sides.
  const old = editorTabs();
  old.storage.set("state", JSON.stringify({ active: "\nb", open: [{ path: "a" }, { path: "b" }] }));
  old.editor.restore(old.cx);
  assert.deepEqual(old.strips(), ["a [b]"]);
  // A side kept with nothing on it is not brought back.
  const lone = editorTabs();
  lone.storage.set("state", JSON.stringify({ split: { dir: "right", ratio: 0.5 }, shown: [null, "\na"], at: 1, open: [{ path: "a", side: 1 }] }));
  lone.editor.restore(lone.cx);
  assert.deepEqual(lone.strips(), ["[a]"]);
  assert.equal(lone.editor.split, null);
});

test("a Markdown file's page opens beside its text, follows it and goes with it", () => {
  const { editor, cx, open, storage, strips } = editorTabs();
  const note = open("note.md");
  note.state = { release() {} };
  editor.command("preview-aside", cx);
  assert.deepEqual(strips(), ["[note.md]", "page:[note.md]"]);
  assert.equal(editor.cur, note.side);
  const other = open("other");
  assert.deepEqual(strips(), ["note.md [other]", "page:[note.md]"]);
  editor.store();
  const next = editorTabs();
  next.storage.set("state", storage.get("state"));
  next.editor.restore(next.cx);
  assert.deepEqual(next.strips(), ["note.md [other]", "page:[note.md]"]);
  // A page kept on its text's side is not brought back.
  const same = editorTabs();
  same.storage.set("state", JSON.stringify({ split: { dir: "right", ratio: 0.5 }, shown: [], at: 0,
    open: [{ path: "note.md" }, { path: "note.md", page: true }, { path: "other", side: 1 }] }));
  same.editor.restore(same.cx);
  assert.deepEqual(same.strips(), ["[note.md]", "[other]"]);
  // The page is not sent across, and its text changes places with it.
  const page = editor.pageBeside(note);
  editor.tabAction("split-right", page, cx);
  assert.deepEqual(strips(), ["note.md [other]", "page:[note.md]"]);
  assert.equal(editor.zone(page, { x: 100, y: 400 }, { width: 1000, height: 800 }), null);
  editor.tabAction("split-right", note, cx);
  assert.deepEqual(strips(), ["other page:[note.md]", "[note.md]"]);
  editor.tabAction("split-right", note, cx);
  assert.deepEqual(strips(), ["other [note.md]", "page:[note.md]"]);
  editor.show(other, cx);
  // The command again closes the page, and so does closing the text.
  editor.previewAside(note, cx);
  assert.deepEqual(strips(), ["[other] note.md"]);
  editor.previewAside(note, cx);
  editor.tabAction("close", note, cx);
  assert.deepEqual(strips(), ["[other]"]);
  assert.equal(other.side, editor.sides[0]);
});

test("a dragged tab lands on the other side, or on a new one at the edge it is near", () => {
  const { editor, cx, open, strips } = editorTabs();
  const a = open("a"), box = { width: 1000, height: 800 };
  const key = (d, x, y) => editor.zone(d, { x, y }, box)?.key ?? null;
  // The only tab makes no side.
  assert.equal(key(a, 900, 400), null);
  const b = open("b");
  assert.deepEqual([key(b, 900, 400), key(b, 100, 400), key(b, 500, 700), key(b, 500, 100), key(b, 500, 400), key(b, 500, 20), key(b, 1100, 400)],
    ["right", "left", "down", "up", null, null, null]);
  // Dropped at the left edge: the tab is the first side.
  editor.drag = { doc: b, moving: true, zone: editor.zone(b, { x: 100, y: 400 }, box), at: { x: 100, y: 400 } };
  editor.released(cx);
  assert.deepEqual(strips(), ["[b]", "[a]"]);
  assert.equal(editor.drag, null);
  // With two sides, only the other one takes it.
  editor.split.ratio = 0.25;
  assert.deepEqual([key(b, 100, 400), key(b, 300, 400), key(a, 300, 400), key(a, 100, 400)], [null, "across", null, "across"]);
  editor.drag = { doc: a, moving: true, zone: editor.zone(a, { x: 100, y: 400 }, box), at: { x: 100, y: 400 } };
  editor.released(cx);
  assert.deepEqual(strips(), ["b [a]"]);
});

test("a close that waits goes back to a file that is still there, and Escape cancels it from either side", () => {
  const { editor, cx, open, strips } = editorTabs();
  const note = open("note.md"), y = open("y"), x = open("x");
  note.state = { release() {} };
  editor.tabAction("split-right", y, cx);
  editor.tabAction("split-right", x, cx);
  editor.previewAside(note, cx);
  assert.deepEqual(strips(), ["[note.md]", "y x page:[note.md]"]);
  // An unsaved file is asked about, with the page as the tab to go back to.
  x.dirty = true;
  editor.tabAction("close", x, cx);
  assert.equal(editor.closing.back, editor.pageBeside(note));
  assert.deepEqual(strips(), ["[note.md]", "y [x] page:note.md"]);
  // The page goes meanwhile: the close goes back to a tab that is there.
  editor.previewAside(note, cx);
  editor.advanceClose(x);
  assert.deepEqual(strips(), ["[note.md]", "[y]"]);
  // The keyboard on the first side, a close asked about on the second: Escape cancels it.
  y.dirty = true;
  editor.tabAction("close", y, cx);
  editor.cur = editor.sides[0];
  editor.command("escape", cx);
  assert.equal(editor.closing, null);
  assert.deepEqual(strips(), ["[note.md]", "[y]"]);
});

test("a tab's menu opens the file's history in the diff pane, named as git has the file", async () => {
  const overlays = [], sent = [], commands = [], calls = [];
  let panesNow = [{ pane: "editor", tab: "tab", mod: "file-editor" }];
  let answer = { code: 0, stdout: "/repo\nsrc/deep/\n" };
  const { editor, open, notes } = editorTabs({
    openOverlay: overlay => overlays.push(overlay),
    exec: async (...args) => { calls.push(args); return answer; },
    panes: () => panesNow,
    setShared: (key, value) => sent.push([key, value]),
    run: (command, args) => commands.push([command, args]),
  });
  editor.tab = "tab";
  const d = open("/link/to/src/deep/file[1].js", false, "remote");
  const items = () => { editor.openTabMenu(d); return overlays.at(-1).props.tabMenu.items.map(item => item[0]); };
  // Without the diff pane installed there is nothing to show a history.
  assert.equal(items().includes("history"), false);
  editor.diffThere = true;
  assert.equal(items().at(-1), "history");

  const { cx, settle } = events();
  const choose = async () => { editor.tabAction("history", d, cx); await settle(); };
  await choose();
  // Asked of git in the file's folder, on the file's machine: the path may reach it by a link.
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), ["git", ["rev-parse", "--show-toplevel", "--show-prefix"], { cwd: "/link/to/src/deep", on: "remote", timeout: 10000 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.split", { pane: "editor", direction: "down", mod: "git-diff", props: { tab: "tab" } }]);
  const [key, { at, ...request }] = JSON.parse(JSON.stringify(sent.at(-1)));
  assert.equal(key, "git-diff.open");
  assert.equal(typeof at, "number");
  assert.deepEqual(request, { tab: "tab", root: "/repo", on: "remote", source: { kind: "history", path: "src/deep/file[1].js" } });

  // The tab's diff pane takes it when there is one. A file at the top of its checkout has no folder before its name.
  panesNow = [...panesNow, { pane: "diff", tab: "tab", mod: "git-diff" }];
  answer = { code: 0, stdout: "/repo\n\n" };
  await choose();
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.focus", { pane: "diff" }]);
  assert.equal(sent.at(-1)[1].source.path, "file[1].js");

  // Not in a repository: it says so, and asks the diff pane for nothing.
  answer = { code: 128, stdout: "", stderr: "fatal: not a git repository" };
  const before = sent.length;
  await choose();
  assert.equal(sent.length, before);
  assert.equal(notes.at(-1), "This file is not in a Git repository");
});
