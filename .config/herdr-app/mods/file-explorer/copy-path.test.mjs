import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);

// The menu's rows with ops.js as it is, on a system that has the file clipboard and the Trash
// (`share`) or not. What a row copies goes to `clipboard`, and its toast to `toasts`.
function setup({ share = true } = {}) {
  const clipboard = [], toasts = [];
  const host = { notify: toast => toasts.push(toast), window: () => ({ platform: "macos" }), settings: () => ({}) };
  const ops = functionsFrom(source("ops"), host, ["copyPath", "under", "base", "parent", "within", "trashName", "filesApp"]);
  Object.assign(ops, { canShare: () => share, canTrash: () => share, request() {}, openPane() {} });
  const { rows } = functionsFrom(source("menu"), { ops, external: { choices: () => [], isReveal: () => false } }, ["rows"]);
  const cx = { write_to_clipboard: text => clipboard.push(text) };
  const labels = menu => Array.from(rows(menu)).filter(row => row.act).map(row => row.label);
  const choose = (menu, label) => rows(menu).find(row => row.label === label).act(cx);
  return { ops, rows, labels, choose, cx, clipboard, toasts };
}

test("a file's menu copies its path, absolute and under the folder shown, apart from Copy", () => {
  const { rows, labels, choose, clipboard, toasts } = setup();
  const menu = { root: "/work/demo", path: "src/app.js", dir: false };
  const all = labels(menu);
  // Their own group, after the file clipboard's and before the Trash.
  assert.deepEqual(all.slice(all.indexOf("Copy")), ["Copy", "Paste in “src”", "Add Files…", "Copy Path", "Copy Relative Path", "Move to Trash…"]);
  assert.equal(rows(menu).find(row => row.label === "Copy Path").rule, true);
  choose(menu, "Copy Path");
  choose(menu, "Copy Relative Path");
  assert.deepEqual(clipboard, ["/work/demo/src/app.js", "src/app.js"]);
  assert.deepEqual(JSON.parse(JSON.stringify(toasts)), [
    { title: "Copied the path of “app.js”", body: "/work/demo/src/app.js" },
    { title: "Copied the relative path of “app.js”", body: "src/app.js" },
  ]);
});

test("a folder on a connected machine copies its path as it is there, with no file clipboard", () => {
  const { labels, choose, clipboard } = setup({ share: false });
  const menu = { root: "/srv/app", on: "vps", path: "lib/util", dir: true };
  const all = labels(menu);
  assert.ok(!all.includes("Copy"));
  assert.deepEqual(all.slice(all.indexOf("Duplicate")), ["Duplicate", "Copy Path", "Copy Relative Path"]);
  choose(menu, "Copy Path");
  choose(menu, "Copy Relative Path");
  assert.deepEqual(clipboard, ["/srv/app/lib/util", "lib/util"]);
});

test("with nothing clicked, the menu copies the folder shown, and has no relative path", () => {
  const { labels, choose, clipboard, toasts } = setup();
  for (const root of ["/work/demo", "/"]) {
    const menu = { root, path: null, project: root };
    const all = labels(menu);
    assert.equal(all.at(-1), "Copy Path");
    assert.ok(!all.includes("Copy Relative Path"));
    choose(menu, "Copy Path");
  }
  assert.deepEqual(clipboard, ["/work/demo", "/"]);
  assert.deepEqual(toasts.map(t => t.title), ["Copied the path of “demo”", "Copied the path of “/”"]);
});

test("on Windows the relative path has `/` between its parts, as Search copies it", () => {
  const { ops, cx, clipboard, toasts } = setup();
  ops.copyPath(cx, "C:\\work\\demo", "src/app.js", true);
  ops.copyPath(cx, "C:\\work\\demo\\", "", false);
  assert.deepEqual(clipboard, ["src/app.js", "C:\\work\\demo\\"]);
  assert.deepEqual(toasts.map(t => t.title), ["Copied the relative path of “app.js”", "Copied the path of “demo”"]);
});

test("the keys copy the selected row's path, only while the tree has the keyboard", () => {
  const { ops, cx, clipboard } = setup();
  const panel = view(source("main"), { ops });
  let focused = true;
  Object.assign(panel, { root: "/work/demo", tree: ["src", "src/app.js"], cursor: "src/app.js", handle: { is_focused: () => focused } });
  panel.copySelected(cx, false);
  panel.copySelected(cx, true);
  assert.deepEqual(clipboard, ["/work/demo/src/app.js", "src/app.js"]);
  focused = false;
  panel.copySelected(cx, false);
  focused = true;
  // A cursor left on a row that is no longer drawn, or none: nothing is selected.
  for (const cursor of ["gone.txt", null]) {
    panel.cursor = cursor;
    panel.copySelected(cx, false);
  }
  panel.cursor = "src";
  panel.root = null;
  panel.copySelected(cx, false);
  assert.equal(clipboard.length, 2);
});
