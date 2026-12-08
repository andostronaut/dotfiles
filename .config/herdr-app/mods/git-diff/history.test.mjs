// node --test packages/git-diff/mods/git-diff/history.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { events, view } from "../../../../docs/tests/mod-view.mjs";
import * as diff from "./diff.js";
import * as history from "./history.js";
import * as review from "./review.js";
import * as syntax from "./syntax.js";
import * as wrap from "./wrap.js";

const LINES = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
const text = (lines) => lines.join("\n") + "\n";
// What the pane made, as this file's own objects: the pane runs in a context of its own.
const plain = (value) => JSON.parse(JSON.stringify(value ?? null));

// A scratch repository whose file was added, edited, renamed with an edit, then edited on two
// branches that were merged, and a pane that reads it with the real git. The names are ones
// git would read as patterns without `--literal-pathspecs`.
const fixture = (t, { page = history.PAGE, find = history.FIND } = {}) => {
  let root = realpathSync(mkdtempSync(join(tmpdir(), "git-diff-history-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // Without Git's own variables. A hook in a linked worktree gets GIT_DIR, and with it these
  // commands would run against the checkout the tests are in, not the folder made for them.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  let clock = 1700000000;
  const calls = [];
  const exec = (command, args, { cwd }) => {
    calls.push(args);
    // Every commit a minute after the one before: the order of the rows is by these.
    const at = `@${clock} +0000`;
    const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at };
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
    clock += 60;
    for (const [path, value] of Object.entries(files)) writeFileSync(join(root, path), value);
    run("add", "-A"); run("commit", "-qm", subject);
    return run("rev-parse", "HEAD");
  };
  run("init", "-q", "-b", "main");
  root = run("rev-parse", "--show-toplevel");
  run("config", "user.name", "Ada Fixture"); run("config", "user.email", "fixture@example.invalid");
  const shas = {};
  shas.add = commit("Add", { "a[1].txt": text(LINES) });
  shas.edit = commit("Edit", { "a[1].txt": text([...LINES, "nine"]) });
  run("mv", "a[1].txt", "b[2].txt");
  shas.rename = commit("Rename and edit", { "b[2].txt": text(["one", "TWO", ...LINES.slice(2), "nine"]) });
  run("switch", "-qc", "side");
  shas.side = commit("Side edit", { "b[2].txt": text(["one", "TWO", ...LINES.slice(2), "nine", "side"]) });
  run("switch", "-q", "main");
  shas.main = commit("Main edit", { "b[2].txt": text(["zero", "one", "TWO", ...LINES.slice(2), "nine"]) });
  clock += 60;
  run("merge", "-q", "--no-edit", "side");
  shas.merge = run("rev-parse", "HEAD");
  shas.other = commit("Another file", { "other.txt": "x\n" });

  const { cx, settle } = events();
  const scrolled = [];
  let state = {};
  const make = (host = {}) => view(new URL("./main.js", import.meta.url), {
    diff, review, syntax, wrap, history: { ...history, PAGE: page, FIND: find },
    exec: async (command, args, o) => exec(command, args, o),
    shared: (key) => state[key] ?? null, setShared: (key, value) => { state[key] = value; },
    watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }),
    settings: () => ({}), spaces: () => [], panes: () => [{ tab: "tab", pane: "diff", mod: "git-diff" }], app: () => ({ active: true }),
    run() {},
    ...host,
  });
  const pane = make();
  Object.assign(pane, {
    tab: "tab", pending: {}, viewed: {}, groups: [], cur: null, doc: null, req: null, hist: null, stepId: null, before: null,
    whole: false, wrap: true, mode: "auto",
    handle: { focus() {} },
    scroll: { scroll_to_item() {} },
    stepScroll: { scroll_to_item: (i) => scrolled.push(i) },
    // Read the lists at once, with no watch of the folder.
    watch() {},
  });
  // A pane as the app starts one, with what the last one left to restore.
  const restart = async (last) => {
    const handle = { new: () => ({ scroll_to_item() {} }) };
    const next = make({
      props: () => ({ tab: "tab" }), checking: () => false, VirtualListScrollHandle: handle,
      localStorage: { getItem: (name) => (name === "last" ? last : null), setItem() {} },
      // No command ever comes: the loop that waits for one ends at once, and is not waited for.
      nextCommand: () => Promise.reject(new Error("no commands in a test")),
      // Nor a watch of the folder: it fails, and the pane goes on without one.
      watchFolder: () => { const w = Promise.reject(new Error("no watch in a test")); w.cancel = () => {}; return w; },
    });
    const quiet = (body) => cx.spawn((inner) => Promise.resolve(body(inner)).catch(() => {}));
    next.init(null, { ...cx, spawn: quiet, focus_handle: () => ({ focus() {} }), timer: { every() {} } });
    await settle();
    return next;
  };
  const open = async (request) => { pane.take(request, cx); await settle(); };
  const ask = (path, more = {}) => ({ root, on: null, source: { kind: "history", path, ...more } });
  const subjects = () => pane.hist.rows.map((r) => r.subject);
  const changed = () => pane.doc.hunks.flatMap((h) => h.lines.filter((l) => l.kind !== " ").map((l) => l.kind + l.text));
  return { root, run, commit, shas, pane, cx, settle, open, ask, subjects, changed, calls, scrolled, restart, shared: (key) => state[key] ?? null, write: (path, value) => writeFileSync(join(root, path), value) };
};

test("the log of one file: its commits newest first, each with the name the file had then", (t) => {
  const { run, commit, shas } = fixture(t);
  const READ = ["--no-optional-locks", "--literal-pathspecs"];
  const rows = history.parseLog(run(...READ, ...history.logArgs(shas.other, "b[2].txt", 50)));
  // The merge changed the file against both of its parents, and `--follow` lists no merge.
  assert.deepEqual(rows.map((r) => r.subject), ["Main edit", "Side edit", "Rename and edit", "Edit", "Add"]);
  assert.deepEqual(rows.map((r) => [r.mark, r.path, r.from]), [
    ["M", "b[2].txt", null], ["M", "b[2].txt", null], ["R", "b[2].txt", "a[1].txt"], ["M", "a[1].txt", null], ["A", "a[1].txt", null],
  ]);
  assert.deepEqual(rows.map((r) => r.sha), [shas.main, shas.side, shas.rename, shas.edit, shas.add]);
  assert.deepEqual(rows.map((r) => r.parent), [shas.rename, shas.rename, shas.edit, shas.add, null]);
  assert.equal(rows[0].author, "Ada Fixture");
  assert.equal(rows[0].time, 1700000000 + 5 * 60);

  // A shorter read is the start of a longer one: more rows are read as a longer list.
  const short = history.parseLog(run(...READ, ...history.logArgs(shas.other, "b[2].txt", 2)));
  assert.deepEqual(short.map((r) => r.sha), rows.slice(0, 2).map((r) => r.sha));
  // `--skip` is no way to the next rows: git counts it before it keeps to the file.
  const skipped = history.parseLog(run(...READ, ...history.logArgs(shas.other, "b[2].txt", 2).toSpliced(5, 0, "--skip=2")));
  assert.deepEqual(skipped.map((r) => r.sha), short.map((r) => r.sha));

  // A subject written to look like a second commit, whose ID is an option of `git diff`: the
  // commit is one row, by its own ID, and nothing in a row is anything but a commit ID.
  run("commit", "-q", "--allow-empty", "-m", "plain");
  const forged = `innocent\x1e--output=/tmp/forged\x1fHEAD\x1f1700000000\x1fMallory\x1flooks fine`;
  const crafted = commit(forged, { "b[2].txt": text(["crafted"]) });
  const now = history.parseLog(run(...READ, ...history.logArgs(crafted, "b[2].txt", 50)));
  assert.equal(now.length, rows.length + 1);
  assert.equal(now[0].sha, crafted);
  assert.equal(now[0].subject, forged);
  assert.equal(now[0].path, "b[2].txt");
  for (const r of now) { assert.match(r.sha, /^[0-9a-f]{40}$/); if (r.parent !== null) assert.match(r.parent, /^[0-9a-f]{40}$/); }
  // The same text as git would print it for a commit that is not one: no row.
  assert.deepEqual(history.parseLog(`\x1e--output=/tmp/x\x1fHEAD\x1f1\x1fMallory\x1fsubject\x1f\0\nM\0b.txt\0`), []);
  assert.deepEqual(history.parseLog(`\x1e${crafted}\x1f--output=/tmp/x\x1f1\x1fMallory\x1fsubject\x1f\0\nM\0b.txt\0`), []);

  // Without `--follow` the history would stop at the commit that renamed the file.
  assert.equal(run(...READ, "log", "--format=%s", shas.other, "--", "b[2].txt").split("\n").includes("Edit"), false);
});

test("a request names a path and at most one commit, and nothing else reaches git", () => {
  const check = (source) => history.check(source, review.oid);
  assert.throws(() => check({ kind: "history" }), /Choose a file/);
  assert.throws(() => check({ kind: "history", path: "" }), /Choose a file/);
  assert.throws(() => check({ kind: "history", path: 7 }), /Choose a file/);
  assert.throws(() => check({ kind: "history", path: "a", at: "--output=/tmp/x" }), /starts at a commit/);
  assert.throws(() => check({ kind: "history", path: "a", at: "HEAD" }), /starts at a commit/);
  assert.doesNotThrow(() => check({ kind: "history", path: "--output=x", at: "a".repeat(40) }));
  // A path that looks like an option is still a path: it comes after `--`.
  const args = history.logArgs("a".repeat(40), "--output=x", 10);
  assert.deepEqual(args.slice(-2), ["--", "--output=x"]);
  // A history's key is the file's, whichever commit is shown, and no other source's.
  const keys = [{ kind: "history", path: "a" }, { kind: "history", path: "b" }, { kind: "work" }, { kind: "commit", sha: "a".repeat(40) }].map(review.sourceKey);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(review.sourceKey({ kind: "history", path: "a", at: "a".repeat(40) }), review.sourceKey({ kind: "history", path: "a" }));
});

test("the pane lists a file's commits and shows what each changed in it, across a rename", async (t) => {
  const { root, shas, pane, open, ask, subjects, changed, write, cx, settle, calls, shared } = fixture(t);
  write("b[2].txt", text(["zero", "one", "TWO", ...LINES.slice(2), "nine", "side", "not committed"]));
  await open(ask("b[2].txt"));
  assert.equal(pane.error, null);
  assert.deepEqual(subjects(), ["Uncommitted changes", "Main edit", "Side edit", "Rename and edit", "Edit", "Add"]);
  // What is not committed is shown first, against the last commit.
  assert.equal(pane.stepId, "work");
  assert.deepEqual(changed(), ["+not committed"]);
  assert.deepEqual(plain(pane.file()), { path: "b[2].txt", mark: "M", from: null, add: 1, del: 0, group: "files" });
  // It is a read: no hunk can be staged from it, and nothing is ticked.
  assert.equal(pane.doc.stage, undefined);
  pane.command("viewed", cx);
  assert.deepEqual(plain(pane.viewed), {});

  // The commit that renamed the file: one diff of what changed in it, not a whole new file.
  await pane.showStep(cx, shas.rename);
  assert.deepEqual(changed(), ["-two", "+TWO"]);
  assert.deepEqual(plain(pane.file()), { path: "b[2].txt", mark: "R", from: "a[1].txt", add: 1, del: 1, group: "files" });
  assert.equal(pane.step().sub.startsWith("Renamed from a[1].txt · " + shas.rename.slice(0, 7)), true);

  // Before the rename the file is read by the name it had then.
  await pane.showStep(cx, shas.edit);
  assert.deepEqual(changed(), ["+nine"]);
  assert.equal(pane.file().path, "a[1].txt");
  // A first commit is compared with nothing.
  await pane.showStep(cx, shas.add);
  assert.deepEqual(changed(), LINES.map((l) => "+" + l));
  assert.equal(pane.file().mark, "A");

  // J and K: the older and the newer row, and no further than the ends.
  pane.command("next", cx); await settle();
  assert.equal(pane.stepId, shas.add);
  pane.command("prev", cx); await settle();
  assert.equal(pane.stepId, shas.edit);
  // The editor opens the file by the name it has now, not the one it had in the commit shown.
  assert.equal(pane.file().path, "a[1].txt");
  pane.command("edit", cx);
  assert.equal(shared("file-editor.open").path, `${root}/b[2].txt`);
  // The path given to git is the one asked for, after `--`.
  const logs = calls.filter((a) => a.includes("--follow"));
  assert.equal(logs.length, 1);
  assert.deepEqual(plain(logs[0].slice(-2)), ["--", "b[2].txt"]);
});

test("a commit asked for is the one shown, and the list starts at it when the last commit doesn't lead to it", async (t) => {
  const { shas, pane, open, ask, subjects, run, commit, write } = fixture(t);
  await open(ask("b[2].txt", { at: shas.edit }));
  assert.equal(pane.stepId, shas.edit);
  assert.equal(pane.hist.live, true);
  assert.equal(subjects().length, 5);

  // A commit that didn't change the file (a merge, the newer end of a comparison): the row
  // shown is the last one before it that did, not the newest row.
  write("b[2].txt", text(["not committed"]));
  await open(ask("b[2].txt", { at: shas.merge }));
  assert.equal(subjects()[0], "Uncommitted changes");
  assert.equal(pane.stepId, shas.main);
  run("checkout", "-q", "--", "b[2].txt");

  // A commit of another branch: the last commit doesn't have it behind it.
  run("switch", "-qc", "elsewhere", shas.rename);
  const far = commit("Elsewhere", { "b[2].txt": text(["elsewhere"]) });
  run("switch", "-q", "main");
  await open(ask("b[2].txt", { at: far }));
  assert.equal(pane.hist.live, false);
  assert.deepEqual(subjects(), ["Elsewhere", "Rename and edit", "Edit", "Add"]);
  assert.equal(pane.stepId, far);

  // A file git doesn't have, and a commit that is not one: nothing to show, and it says why.
  await open(ask("missing.txt"));
  assert.deepEqual(subjects(), []);
  assert.equal(pane.doc, null);
  assert.equal(pane.error, null);
  await open(ask("b[2].txt", { at: "--output=/tmp/x" }));
  assert.match(pane.error, /starts at a commit/);
});

test("the first commits are read, and more of them when the list runs out", async (t) => {
  const { shas, pane, open, ask, subjects, cx, settle } = fixture(t, { page: 2, find: 4 });
  const again = fixture(t, { page: 2, find: 4 });
  await open(ask("b[2].txt"));
  assert.deepEqual(subjects(), ["Main edit", "Side edit"]);
  assert.equal(pane.hist.more, true);
  pane.more(cx); pane.more(cx); await settle();
  assert.deepEqual(subjects(), ["Main edit", "Side edit", "Rename and edit", "Edit"]);
  // Past the last row listed, J reads further back and goes on to the first new row.
  await pane.showStep(cx, shas.edit);
  pane.command("next", cx); await settle();
  assert.deepEqual(subjects().at(-1), "Add");
  assert.equal(pane.stepId, shas.add);
  // A new commit of the file while the oldest row listed is shown: the row is still listed.
  const { commit } = again;
  again.pane.take(again.ask("b[2].txt"), cx); await settle();
  await again.pane.showStep(cx, again.shas.side);
  assert.deepEqual(again.subjects(), ["Main edit", "Side edit"]);
  commit("Later", { "b[2].txt": text(["later"]) });
  again.pane.peek(cx); await settle();
  assert.deepEqual(again.subjects(), ["Later", "Main edit", "Side edit", "Rename and edit"]);
  assert.equal(again.pane.stepId, again.shas.side);

  // The read came back short of what was asked: there is nothing older.
  pane.more(cx); await settle();
  assert.equal(pane.hist.more, false);
  assert.equal(subjects().length, 5);
  pane.command("next", cx); await settle();
  assert.equal(pane.stepId, shas.add);
});

test("a new commit and a change to the file show in a history that is open", async (t) => {
  const { shas, pane, open, ask, subjects, changed, write, commit, cx, settle } = fixture(t);
  await open(ask("b[2].txt"));
  await pane.showStep(cx, shas.rename);
  assert.equal(subjects()[0], "Main edit");
  // The file is edited: a row for what is not committed, and the commit shown stays.
  write("b[2].txt", text(["later"]));
  pane.peek(cx); await settle();
  assert.equal(subjects()[0], "Uncommitted changes");
  assert.equal(pane.stepId, shas.rename);
  await pane.showStep(cx, "work");
  assert.equal(changed().includes("+later"), true);
  // Edited again: the row shown is read again.
  write("b[2].txt", text(["later still"]));
  pane.peek(cx); await settle();
  assert.equal(changed().includes("+later still"), true);
  // On the tick: a change seen while a read is under way is kept for the next tick.
  pane.shown = () => true;
  write("b[2].txt", text(["on the tick"]));
  Object.assign(pane, { stale: true, listing: true, listedAt: 0, cost: 0 });
  pane.tick(cx); await settle();
  assert.equal(pane.stale, true);
  assert.equal(changed().includes("+on the tick"), false);
  pane.listing = false;
  pane.tick(cx); await settle();
  assert.equal(pane.stale, false);
  assert.equal(changed().includes("+on the tick"), true);
  // A history that could not be read is read again as a whole.
  const kept = pane.hist;
  Object.assign(pane, { hist: null, stale: true, listedAt: 0, cost: 0 });
  pane.tick(cx); await settle();
  assert.notEqual(pane.hist, null);
  assert.notEqual(pane.hist, kept);

  // Committed: the row is gone, and the new commit is the one shown in its place.
  const made = commit("Later", {});
  pane.peek(cx); await settle();
  assert.deepEqual(subjects().slice(0, 2), ["Later", "Main edit"]);
  assert.equal(pane.stepId, made);
});

test("the history of the file shown, and the way back to what was shown before", async (t) => {
  const { root, shas, pane, open, ask, cx, settle, write, restart } = fixture(t);
  const commitOf = { root, on: null, source: { kind: "commit", sha: shas.rename, parent: shas.edit, title: "Rename and edit", sub: "" }, path: "b[2].txt", group: "files" };
  await open(commitOf);
  assert.equal(pane.before, null);
  // From a commit's file, that commit is the row shown.
  assert.deepEqual(plain(pane.historyOf(pane.file())), ask("b[2].txt", { at: shas.rename }));
  pane.command("history", cx); await settle();
  assert.equal(pane.req.source.kind, "history");
  assert.equal(pane.stepId, shas.rename);
  assert.deepEqual(plain(pane.before.source), commitOf.source);
  assert.equal(pane.before.path, "b[2].txt");
  assert.equal(pane.before.scope, "auto");

  // After a restart the pane shows the same row, and still has its way back, also in what it
  // keeps for the next restart.
  const next = await restart(pane.pending.last);
  assert.equal(next.req.source.kind, "history");
  assert.equal(next.stepId, shas.rename);
  assert.deepEqual(plain(next.before.source), commitOf.source);
  assert.equal(JSON.parse(next.pending.last).before.source.sha, shas.rename);
  // The history of another file from there keeps the same way back.
  await open(ask("other.txt"));
  assert.deepEqual(plain(pane.before.source), commitOf.source);
  assert.equal(JSON.parse(pane.pending.last).before.source.sha, shas.rename);
  pane.command("back", cx); await settle();
  assert.equal(pane.req.source.kind, "commit");
  assert.equal(pane.cur.path, "b[2].txt");
  assert.equal(pane.before, null);
  assert.equal(pane.hist, null);
  // Nothing to go back to: the key does nothing.
  pane.command("back", cx); await settle();
  assert.equal(pane.req.source.kind, "commit");

  // A file git doesn't have yet has no history to open.
  write("fresh.txt", "new\n");
  await open({ root, on: null, source: { kind: "work" }, path: "fresh.txt" });
  assert.equal(pane.file().mark, "U");
  assert.equal(pane.historyOf(pane.file()), null);
  assert.equal(pane.historyOf({ path: "x", mark: "A", group: "staged" }), null);
  assert.equal(pane.historyOf({ path: "x", mark: "A", group: "unstaged" }), null);
  assert.deepEqual(plain(pane.historyOf({ path: "x", mark: "M", group: "unstaged" })), ask("x"));
});
