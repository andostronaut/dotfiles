// node --test packages/git-panel/mods/git-panel/compare.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as git from "./git.js";

const source = name => new URL(`./${name}.js`, import.meta.url);

// A scratch repository with three commits on one branch and one on a branch of its own, and
// the panel as it stands after reading it: a commit is always above its parents.
const fixture = (t) => {
  let root = realpathSync(mkdtempSync(join(tmpdir(), "git-panel-compare-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // Without Git's own variables. A hook in a linked worktree gets GIT_DIR, and with it these
  // commands would run against the checkout the tests are in, not the folder made for them.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const exec = (command, args, { cwd }) => {
    const r = spawnSync(command, args, { cwd, env, encoding: "utf8" });
    if (r.error) throw r.error;
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const run = (...args) => {
    const r = exec("git", args, { cwd: root });
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  const commit = (subject, files) => {
    for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
    run("add", "."); run("commit", "-qm", subject);
    return run("rev-parse", "HEAD");
  };
  run("init", "-q", "-b", "main");
  root = run("rev-parse", "--show-toplevel");
  run("config", "user.name", "Fixture"); run("config", "user.email", "fixture@example.invalid");
  const first = commit("First", { "story.txt": "one\n", "keep.txt": "same\n" });
  const second = commit("Second", { "story.txt": "one\ntwo\n" });
  const third = commit("Third", { "story.txt": "one\ntwo\nthree\n", "new.txt": "added\n" });
  run("switch", "-qc", "side", second);
  const side = commit("Side", { "side.txt": "elsewhere\n" });
  run("switch", "-q", "main");

  let sent, overlay, requested, platform = "macos";
  const scrolled = [];
  const { rows } = functionsFrom(source("menu"), { openOverlay() {}, ops: { request: (r) => { requested = r; } } }, ["rows"]);
  const panel = view(source("main"), {
    git, exec, any: () => true, height: () => 100,
    openOverlay: (data) => { overlay = data; },
    focused: () => ({ tab: "tab", pane: "pane" }),
    panes: () => [{ tab: "tab", pane: "pane" }],
    setShared: (key, value) => { sent = { key, value }; },
    run() {},
    app: () => ({ platform }),
  });
  const commits = git.parseLog(run(...git.logArgs(10)));
  Object.assign(panel, {
    root, on: null, commits, index: new Map(commits.map((c, i) => [c.sha, i])), details: new Map(), tasks: [],
    status: { branch: "main", oid: third, staged: [], unstaged: [] }, remoteNames: [], hub: null,
    scroll: { scroll_to_item: (at) => { scrolled.push(at); } },
    view: "graph", setView(view) { this.view = view; },
  });
  const cx = { notify() {} };
  // The reads a draw would start.
  const settle = async () => { for (const body of panel.tasks.splice(0)) await body(cx); };
  return { panel, rows, first, second, third, side, cx, settle, scrolled, sent: () => sent, forget: () => { sent = undefined; },
    overlay: () => overlay, requested: () => requested, on: (name) => { platform = name; } };
};

test("a second commit is compared with the selected one, the older first whichever was clicked first", async (t) => {
  const { panel, first, second, third, settle } = fixture(t);
  assert.equal(panel.pair(), null);

  for (const [one, other] of [[first, third], [third, first]]) {
    panel.pick({ kind: "commit", sha: one });
    panel.compare(other);
    assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: one, other });
    const { from, to } = panel.pair();
    assert.deepEqual([from.sha, to.sha], [first, third]);
  }
  await settle();
  const between = panel.details.get(`${first}..${third}`);
  assert.equal(between.error, undefined);
  assert.deepEqual(between.files.map((f) => [f.path, f.mark, f.add, f.del]), [["new.txt", "A", 1, 0], ["story.txt", "M", 2, 0]]);
  assert.equal(between.apart, false);
  // The selected commit's own files are still those against its parent.
  assert.deepEqual(panel.details.get(third).files.map((f) => f.path), ["new.txt", "story.txt"]);
  assert.deepEqual(panel.details.get(first).files.map((f) => f.path), ["keep.txt", "story.txt"]);

  // Another Shift-click changes the second commit and keeps the first.
  panel.compare(second);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: third, other: second });
  await settle();
  assert.deepEqual(panel.details.get(`${second}..${third}`).files.map((f) => f.path), ["new.txt", "story.txt"]);
});

test("a comparison ends with a plain click, and needs a commit selected to start", (t) => {
  const { panel, first, third } = fixture(t);
  panel.pick({ kind: "commit", sha: first });
  panel.compare(third);
  panel.compare(first);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: first });
  assert.equal(panel.pair(), null);

  panel.compare(third);
  panel.pick({ kind: "commit", sha: third });
  assert.equal(panel.pair(), null);

  panel.pick({ kind: "work" });
  panel.compare(third);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: third });

  panel.compare("not-a-commit-read");
  assert.equal(panel.pair(), null);
});

test("a file of a comparison asks Git Diff for both commits", (t) => {
  const { panel, first, third, sent } = fixture(t);
  panel.pick({ kind: "commit", sha: third });
  panel.compare(first);
  panel.show("story.txt", null);
  const { key, value } = sent();
  assert.equal(key, "git-diff.open");
  assert.equal(value.tab, "tab");
  assert.equal(value.path, "story.txt");
  assert.deepEqual({ ...value.source }, {
    kind: "compare", from: first, to: third,
    title: `${first.slice(0, 7)} → ${third.slice(0, 7)}`, sub: "First → Third",
  });

  // One commit selected is still that commit against its parent.
  panel.pick({ kind: "commit", sha: third });
  panel.show("story.txt", null);
  assert.equal(sent().value.source.kind, "commit");
  assert.equal(sent().value.source.sha, third);
});

test("a file's menu opens its history in Git Diff, at the commit the file is of", async (t) => {
  const { panel, rows, first, third, cx, sent, forget, requested } = fixture(t);
  const item = (m) => rows({ root: panel.root, on: null, tab: "tab", kind: "file", ...m }).find((r) => r.label === "Open History");
  // No commit changed a file git doesn't have yet: one not tracked, or only just added.
  assert.equal(item({ path: "new.txt", mark: "U", work: true, staged: false }), undefined);
  assert.equal(item({ path: "new.txt", mark: "A", work: true, staged: true }), undefined);
  assert.equal(item({ path: "new.txt", mark: "A", work: true, staged: false }), undefined);
  // A file a commit added has that commit, and a deleted one its past.
  assert.notEqual(item({ path: "new.txt", mark: "A", work: false, staged: false }), undefined);
  assert.notEqual(item({ path: "story.txt", mark: "D", work: true, staged: false }), undefined);

  // The menu leaves a request, and the panel sends it on: nothing is run by the menu.
  item({ path: "story.txt", mark: "M", work: true, staged: false }).act();
  assert.deepEqual({ ...requested() }, { root: panel.root, on: null, op: "history", path: "story.txt", tab: "tab" });
  const ask = async () => { forget(); await panel.act(requested(), cx); return sent(); };

  // Of what is not committed: the whole history, from the last commit.
  panel.sel = { kind: "work" };
  let { key, value } = await ask();
  assert.equal(key, "git-diff.open");
  assert.equal(value.tab, "tab");
  assert.equal(value.root, panel.root);
  assert.deepEqual({ ...value.source }, { kind: "history", path: "story.txt" });
  // Of a commit: that commit is the one shown first. Of a comparison: the newer of the two.
  panel.pick({ kind: "commit", sha: first });
  assert.deepEqual({ ...(await ask()).value.source }, { kind: "history", path: "story.txt", at: first });
  panel.compare(third);
  assert.deepEqual({ ...(await ask()).value.source }, { kind: "history", path: "story.txt", at: third });
  // Only in the tab the menu was opened in.
  forget();
  await panel.act({ ...requested(), tab: "another" }, cx);
  assert.equal(sent(), undefined);
});

test("the commit menu compares with the selected commit, through a request", async (t) => {
  const { panel, rows, first, second, third, cx, settle, overlay, requested, sent, forget } = fixture(t);
  const find = (menu) => rows(menu).find((row) => row.label === "Compare with Selected Commit");
  const about = { root: panel.root, on: null, kind: "commit", sha: first, subject: "First", branches: [] };
  assert.equal(find({ ...about, selected: null }), undefined);
  assert.equal(find({ ...about, selected: first }), undefined);

  panel.pick({ kind: "commit", sha: third });
  panel.menu({ kind: "commit", sha: first, subject: "First", branches: [], selected: third });
  find(overlay().props.menu).act();
  assert.deepEqual({ op: requested().op, sha: requested().sha, with: requested().with }, { op: "compare", sha: first, with: third });

  assert.equal(requested().tab, "tab");

  // The menu's choice is a command: once the files are read, the first one opens in Git Diff.
  await panel.act(requested(), cx);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: third, other: first });
  assert.deepEqual([panel.pair().from.sha, panel.pair().to.sha], [first, third]);
  assert.equal(sent(), undefined);
  await settle();
  assert.equal(sent().key, "git-diff.open");
  assert.equal(sent().value.path, "new.txt");
  assert.deepEqual([sent().value.source.kind, sent().value.source.from, sent().value.source.to], ["compare", first, third]);

  // Asked again, with the files already read, it opens at once.
  forget();
  await panel.act(requested(), cx);
  assert.equal(sent().value.path, "new.txt");

  // Nothing opens in a tab that is no longer the focused one, or after another selection.
  forget();
  await panel.act({ ...requested(), tab: "another" }, cx);
  await panel.act({ ...requested(), sha: second }, cx);
  panel.pick({ kind: "commit", sha: first });
  await settle();
  assert.equal(sent(), undefined);

  // A commit that is no longer among those read leaves the selection as it was.
  panel.pick({ kind: "commit", sha: second });
  await panel.act({ ...requested(), with: "gone" }, cx);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: second });
  assert.equal(sent(), undefined);
});

test("two commits on separate lines of history are compared with a warning, here and in Git Diff", async (t) => {
  const { panel, third, side, settle, sent } = fixture(t);
  panel.pick({ kind: "commit", sha: third });
  panel.compare(side);
  await settle();
  const { from, to } = panel.pair();
  assert.deepEqual([from.sha, to.sha].sort(), [third, side].sort());
  assert.equal(panel.details.get(`${from.sha}..${to.sha}`).apart, true);
  panel.show("side.txt", null);
  assert.match(sent().value.source.sub, /^Separate lines of history · /);
});

test("Shift adds a commit, and so does Cmd on a Mac or Ctrl elsewhere", (t) => {
  const { panel, on } = fixture(t);
  const keys = (held) => ({ shift: false, platform: false, control: false, alt: false, ...held });
  assert.equal(panel.adds(keys({})), false);
  assert.equal(panel.adds(keys({ alt: true })), false);
  assert.equal(panel.adds(undefined), false);
  for (const name of ["macos", "linux", "windows"]) {
    on(name);
    assert.equal(panel.adds(keys({ shift: true })), true);
    assert.equal(panel.adds(keys({ platform: true })), name === "macos");
    assert.equal(panel.adds(keys({ control: true })), name !== "macos");
  }
});

test("an end of a comparison leads to its row and keeps the selection", (t) => {
  const { panel, first, third, scrolled } = fixture(t);
  panel.pick({ kind: "commit", sha: third });
  panel.compare(first);
  const selected = { ...panel.sel };
  panel.view = "refs";
  panel.reveal(first);
  assert.equal(panel.view, "graph");
  assert.deepEqual(scrolled, [panel.index.get(first)]);
  assert.deepEqual({ ...panel.sel }, selected);
  panel.reveal("gone");
  assert.equal(scrolled.length, 1);
});
