// node --test packages/back-and-forward/mods/back-and-forward/history.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as H from "./history.js";
import { view } from "../../../../docs/tests/mod-view.mjs";

const spaceList = (layout) => Object.entries(layout).map(([id, tabs]) => ({ id, tabs: tabs.map((tab) => ({ id: tab })) }));
const ALL = spaceList({ a: ["a1", "a2"], b: ["b1"], "box/c": ["box/c1"] });
const at = (space, tab, pane = `${tab}-p`) => ({ space, tab, pane });

// Visits each place in turn, far enough apart that no arrival window is open.
function visit(h, places, panel) {
  let now = 0;
  for (const p of places) H.follow(h, p, panel, (now += 5000));
  return now;
}

// A step as Herdr would land it: a render on the right tab with another pane, then the pane.
function walk(h, direction, now, available = ALL) {
  const target = H.start(h, direction, available, now);
  if (!target) return null;
  H.follow(h, { space: target.space, tab: target.tab, pane: "elsewhere" }, undefined, now + 10);
  H.follow(h, target, target.panel, now + 20);
  return target;
}

test("a step is a tab: panes and panels update it, a new tab or space adds one", () => {
  const h = H.create();
  visit(h, [at("a", "a1", "left"), at("a", "a1", "right")], "files");
  assert.equal(h.steps.length, 1);
  H.follow(h, at("a", "a1", "right"), "changes", 20000);
  assert.deepEqual(h.steps[0], { space: "a", tab: "a1", pane: "right", panel: "changes" });
  H.follow(h, at("b", "b1"), null, 30000);
  assert.equal(h.steps.length, 2);
  assert.deepEqual(h.recent, ["b", "a"]);
});

test("a missing pane or a layout without a side panel keeps what the step had", () => {
  const h = H.create();
  visit(h, [at("a", "a1", "left")], "files");
  H.follow(h, { space: "a", tab: "a1", pane: null }, undefined, 9000);
  assert.deepEqual(h.steps[0], { space: "a", tab: "a1", pane: "left", panel: "files" });
});

test("back and forward return to the pane and panel each tab was left with", () => {
  const h = H.create();
  H.follow(h, at("a", "a1", "left"), "files", 0);
  H.follow(h, at("b", "b1"), null, 5000);
  H.follow(h, at("box/c", "box/c1"), "search", 10000);
  assert.deepEqual(walk(h, -1, 20000), { space: "b", tab: "b1", pane: "b1-p", panel: null });
  assert.deepEqual(walk(h, -1, 30000), { space: "a", tab: "a1", pane: "left", panel: "files" });
  assert.equal(H.nextIndex(h, -1, ALL), null);
  assert.equal(walk(h, 1, 40000).tab, "b1");
  assert.equal(walk(h, 1, 50000).tab, "box/c1");
  assert.equal(H.nextIndex(h, 1, ALL), null);
});

test("a render between the selection commands does not add a step or move the saved pane", () => {
  const h = H.create();
  visit(h, [at("a", "a1", "split-2"), at("b", "b1")]);
  const target = H.start(h, -1, ALL, 100000);
  H.follow(h, at("b", "b1"), undefined, 100001); // still on the old tab
  H.follow(h, { space: "a", tab: "a1", pane: "split-1" }, undefined, 100002);
  assert.equal(target.pane, "split-2");
  assert.equal(h.steps.length, 2);
  assert.equal(h.index, 0);
});

test("going somewhere new after Back drops the forward steps but not the recent spaces", () => {
  const h = H.create();
  visit(h, [at("a", "a1"), at("b", "b1"), at("box/c", "box/c1")]);
  walk(h, -1, 100000);
  walk(h, -1, 110000);
  H.follow(h, at("a", "a2"), undefined, 120000);
  assert.deepEqual(h.steps.map((s) => s.tab), ["a1", "a2"]);
  assert.equal(H.nextIndex(h, 1, ALL), null);
  assert.deepEqual(h.recent, ["a", "b", "box/c"]);
});

test("closed tabs are skipped, and so is a repeat of the tab shown", () => {
  const h = H.create();
  visit(h, [at("a", "a1"), at("b", "b1"), at("a", "a1"), at("a", "a2")]);
  const closedB = spaceList({ a: ["a1", "a2"] });
  // a2 → a1 (index 2), then index 1 (b1) is closed and index 0 repeats a1: nowhere left.
  assert.equal(walk(h, -1, 100000, closedB).tab, "a1");
  assert.equal(H.nextIndex(h, -1, closedB), null);
});

test("the steps and the recent spaces stop at their limits", () => {
  const h = H.create();
  const many = Array.from({ length: H.MAX_STEPS + 20 }, (_, i) => at(`s${i}`, `t${i}`));
  visit(h, many);
  assert.equal(h.steps.length, H.MAX_STEPS);
  assert.equal(h.steps[0].tab, "t20");
  assert.equal(h.recent.length, H.MAX_RECENT);
  assert.equal(h.recent[0], `s${H.MAX_STEPS + 19}`);
});

test("a saved history comes back where it was, without the step in progress", () => {
  const h = H.create();
  visit(h, [at("a", "a1"), at("b", "b1"), at("box/c", "box/c1")], "files");
  walk(h, -1, 100000);
  H.start(h, -1, ALL, 200000);
  const back = H.load(H.save(h));
  assert.deepEqual(back, { ...h, goingTo: null });
  assert.equal(H.nextIndex(back, 1, ALL), 2);
});

test("a broken or foreign save starts empty, and bad steps are dropped", () => {
  for (const text of [null, "", "{", "[]", JSON.stringify({ steps: [at("a", "a1")] })]) {
    assert.deepEqual(H.load(text), H.create());
  }
  const h = H.load(JSON.stringify({
    version: 1,
    index: 2,
    steps: [{ space: "a" }, at("a", "a1"), { space: "b", tab: "b1", pane: 7, panel: 3 }, at("a", "a2")],
    recent: ["a", "a", 4, "b"],
  }));
  assert.deepEqual(h.steps, [at("a", "a1"), { space: "b", tab: "b1", pane: null }, at("a", "a2")]);
  assert.equal(h.index, 1);
  assert.deepEqual(h.recent, ["a", "b"]);
});

// main.js with a recorded Herdr: what a step asks of it, and when the panel comes back.
function mod({ focus, panel = { hidden: false, active: "files" }, store = new Map() }) {
  const commands = [], timers = [];
  const layoutTree = () => ({ id: "root", children: [{ id: "panel", hidden: panel.hidden, children: [
    { id: "panel-body", active: panel.active, children: [{ id: "files" }, { id: "changes" }, { id: "search" }] }] }] });
  const host = {
    H, alias: {}, checking: () => false, focused: () => focus(), layout: layoutTree, spaces: () => ALL,
    panes: () => [{ tab: "a1", pane: "left" }, { tab: "a1", pane: "right" }, { tab: "b1", pane: "b1-p" }],
    // The mod runs in its own realm: copy its arguments into this one to compare them.
    run: (command, args) => commands.push([command, JSON.parse(JSON.stringify(args))]), props: () => null, nextCommand: () => new Promise(() => {}),
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  };
  const m = view(new URL("./main.js", import.meta.url), host);
  const cx = { spawn() {}, timer: { after: (ms, fn) => timers.push([ms, fn]) } };
  m.init(null, cx);
  return { m, cx, commands, timers, store, panel };
}

test("a step selects the space, tab and saved pane, then puts back the panel after the tab bar", () => {
  let where = at("a", "a1", "left");
  const t = mod({ focus: () => where });
  H.follow(t.m.history, where, "changes", 0);
  H.follow(t.m.history, at("b", "b1"), null, 5000);
  where = at("b", "b1");
  t.m.go(-1, t.cx);
  assert.deepEqual(t.commands, [
    ["space.select", { id: "a" }], ["tab.select", { id: "a1" }], ["pane.focus", { pane: "left" }]]);
  assert.equal(t.timers[0][0], 300);
  where = at("a", "a1", "left");
  t.commands.length = 0;
  t.timers[0][1]();
  assert.deepEqual(t.commands, [["layout.select", { stack: "panel-body", child: "changes" }], ["layout.show", { id: "panel" }]]);
});

test("the panel stays as it is when you have already moved on", () => {
  let where = at("a", "a1", "left");
  const t = mod({ focus: () => where });
  H.follow(t.m.history, where, null, 0);
  H.follow(t.m.history, at("b", "b1"), "files", 5000);
  t.m.go(-1, t.cx);
  where = at("b", "b1");
  t.commands.length = 0;
  t.timers[0][1]();
  assert.deepEqual(t.commands, []);
});

test("the history is kept and a new copy reads it back", () => {
  const where = at("a", "a1", "left");
  const t = mod({ focus: () => where });
  H.follow(t.m.history, where, "files", 0);
  t.m.keep();
  const again = mod({ focus: () => where, store: t.store });
  assert.deepEqual(again.m.history.steps, [{ ...where, panel: "files" }]);
});
