import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const paneOps = host => functionsFrom(source("ops"), host, ["openPane", "base", "parent", "within", "under"]);

test("a file row requests a preview on one click and a permanent tab on double-click", () => {
  const requests = [];
  const host = {
    focused: () => ({ tab: "tab" }),
    panes: () => [{ pane: "pane", tab: "tab", mod: "file-editor" }],
    setShared: (key, request) => requests.push([key, request.temporary]),
    run() {},
  };
  const panel = view(source("main"), { ...host, ops: paneOps(host) });
  panel.root = "/project";
  const cx = { notify() {} };
  for (const count of [1, 2]) {
    panel.drag = { path: "file" };
    panel.release(cx, "file", count);
  }
  panel.drag = { path: "file", moving: true };
  panel.release(cx, "file", 1);
  panel.drag = { path: "file" };
  panel.release(cx, "another", 1);
  assert.deepEqual(requests, [["file-editor.open", true], ["file-editor.open", false]]);
});

// A panel on /project/src, a folder of the checkout /project, with a checkout of its own in
// `nested`: the menu of each row, and what a choice asks for.
function checkouts() {
  const menus = [], requests = [], commands = [], rightClicks = new Map();
  let id;
  const element = new Proxy({}, { get: (_, method) => (...args) => {
    if (method === "id") id = args[0];
    if (method === "on_mouse_down" && args[0] === "right") rightClicks.set(id, args[1]);
    return element;
  } });
  const terminal = { pane: "terminal", tab: "tab" };
  const existing = { pane: "diff", tab: "tab", mod: "git-diff" };
  let currentPanes = [terminal];
  const host = {
    focused: () => terminal,
    panes: () => currentPanes,
    openOverlay: overlay => menus.push(overlay.props.menu),
    setShared: (key, request) => requests.push([key, request]),
    run: (command, args) => commands.push([command, args]),
  };
  const ops = { ...paneOps(host), canShare: () => false, canTrash: () => false };
  const { rows } = functionsFrom(source("menu"), { ops, external: { choices: () => [] } }, ["rows"]);
  const { gitMarks } = functionsFrom(source("main"), { ops, View: class {} }, ["gitMarks"]);
  const panel = view(source("main"), {
    ...host, ops, any: menu => rows(menu).some(row => row.act),
    div: () => element, h_flex: () => element, image: () => element, svg: () => element,
    fileIcon() {}, folderIcon() {},
  });
  const root = "/project", cwd = `${root}/src`, nested = `${cwd}/nested`, checkout = "/worktrees/nested";
  const git = gitMarks({ code: 0, stdout: "M  src/staged.txt\0MM src/both.txt\0?? src/new.txt\0!! src/ignored.txt\0" }, root);
  Object.assign(panel, {
    root: cwd, top: root, on: "remote", tree: [], folders: new Set(["nested"]),
    entries: new Map([
      ["", ["staged.txt", "both.txt", "new.txt", "ignored.txt", "clean.txt"].map(name => ({ name })).concat({ name: "nested", dir: true, repo: checkout })],
      ["nested", [{ name: "[draft].txt" }]],
    ]),
    nestedGit: new Map([["nested", gitMarks({ code: 0, stdout: " M [draft].txt\0" }, nested, checkout)]]),
  });
  panel.rows("", 0, [], {}, { git });
  const menuFor = path => { rightClicks.get(`file-${path}`)(); return menus.at(-1); };
  return { rows, menuFor, requests, commands, root, checkout, split: () => { currentPanes = [terminal]; }, shown: () => { currentPanes = [terminal, existing]; } };
}

test("the Git diff action targets the clicked checkout, path and change group", () => {
  const { rows, menuFor, requests, commands, root, checkout, shown } = checkouts();
  const diff = (menu, installed = true) => rows(menu, null, installed).find(row => row.label === "Open Diff");
  for (const path of ["clean.txt", "ignored.txt", "nested"]) assert.equal(diff(menuFor(path)), undefined);
  assert.equal(diff(menuFor("staged.txt"), false), undefined);

  diff(menuFor("staged.txt")).act();
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.split", { pane: "terminal", direction: "right", mod: "git-diff", props: { tab: "tab" } }]);
  shown();
  for (const [file, worktree, path, group] of [
    ["staged.txt", root, "src/staged.txt", "staged"],
    ["both.txt", root, "src/both.txt", "unstaged"],
    ["new.txt", root, "src/new.txt", "unstaged"],
    ["nested/[draft].txt", checkout, "[draft].txt", "unstaged"],
  ]) {
    diff(menuFor(file)).act();
    assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.focus", { pane: "diff" }]);
    const [key, request] = JSON.parse(JSON.stringify(requests.at(-1)));
    assert.equal(key, "git-diff.open");
    const { at, ...target } = request;
    assert.equal(typeof at, "number");
    assert.deepEqual(target, { tab: "tab", root: worktree, on: "remote", source: { kind: "work" }, path, group });
  }
});

test("a file git has opens its history in the diff pane, by its checkout and its path there", () => {
  const { rows, menuFor, requests, commands, root, checkout, shown } = checkouts();
  const labels = (menu, installed = true) => Array.from(rows(menu, null, installed)).filter(row => row.act).map(row => row.label);
  const history = (menu, installed = true) => rows(menu, null, installed).find(row => row.label === "Open History");
  // No commit changed a file git doesn't have yet, or one it ignores; a folder has no history.
  for (const path of ["new.txt", "ignored.txt", "nested"]) assert.equal(history(menuFor(path)), undefined);
  // The diff pane is not installed: nothing would show it.
  assert.equal(history(menuFor("clean.txt"), false), undefined);
  // A changed file has both, the diff first.
  assert.deepEqual(labels(menuFor("both.txt")).slice(0, 2), ["Open Diff", "Open History"]);
  assert.equal(labels(menuFor("clean.txt"))[0], "Open History");

  history(menuFor("clean.txt")).act();
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.split", { pane: "terminal", direction: "right", mod: "git-diff", props: { tab: "tab" } }]);
  shown();
  for (const [file, worktree, path] of [
    ["clean.txt", root, "src/clean.txt"],
    ["staged.txt", root, "src/staged.txt"],
    ["nested/[draft].txt", checkout, "[draft].txt"],
  ]) {
    history(menuFor(file)).act();
    assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.focus", { pane: "diff" }]);
    const [key, request] = JSON.parse(JSON.stringify(requests.at(-1)));
    assert.equal(key, "git-diff.open");
    const { at, ...target } = request;
    assert.equal(typeof at, "number");
    assert.deepEqual(target, { tab: "tab", root: worktree, on: "remote", source: { kind: "history", path } });
  }
});

test("keyboard navigation follows visible tree rows and the explicit reveal opens only the ancestor path", () => {
  const opened = [], scrolled = [], toggled = [];
  let file = "lib/src/main.js", refreshed = 0;
  const parent = p => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const panel = view(new URL("./main.js", import.meta.url), { ops: { parent }, notify() {} });
  const cx = { notify() {}, stop_propagation() {} };
  Object.assign(panel, {
    handle: { focus() {}, is_focused: () => true }, scroll: { scroll_to_item(i) { scrolled.push(i); } },
    folders: new Set(["docs"]), activeFile: () => file, refresh() { refreshed++; },
    entry: p => ({ dir: ["lib", "lib/src"].includes(p) }), open: p => opened.push(p),
    toggle: p => { toggled.push(p); panel.folders.delete(p); },
    tree: ["docs", "lib", "lib/src", file, "readme.md"],
  });
  panel.reveal(cx);
  assert.equal(refreshed, 1);
  assert.equal(panel.cursor, file);
  assert.deepEqual([...panel.folders], ["docs", "lib", "lib/src"]);
  const key = key => panel.treeKey({ key, modifiers: {} }, cx);
  key("left"); assert.equal(panel.cursor, "lib/src");
  key("right"); key("enter"); assert.deepEqual(opened, [file]);
  key("up"); key("left"); assert.deepEqual(toggled, ["lib/src"]);
  key("down"); assert.equal(scrolled.at(-1), 3);
  file = null; panel.reveal(cx); assert.equal(refreshed, 1);
});
