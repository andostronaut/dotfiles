// node --test packages/git-panel/mods/git-panel/refs.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as git from "./git.js";
import { sections, stashParts, isFolded, words, TAGS, MOST } from "./refs.js";

const head = (name, time, more = {}) => ({ name, sha: name.padEnd(40, "0"), time, upstream: null, ...more });
const remote = (name, time) => ({ name, remote: name.split("/")[0], branch: name.slice(name.indexOf("/") + 1), sha: name.padEnd(40, "1"), time });
const tag = (name, time) => ({ name, sha: name.padEnd(40, "2"), time });
const stash = (index, subject) => ({ index, ref: `stash@{${index}}`, sha: String(index).padEnd(40, "3"), time: 100 - index, subject });

const read = {
  heads: [head("alpha", 10), head("main", 20), head("zeta", 30), head("done", 5)],
  remotes: [remote("origin/main", 20), remote("origin/zeta", 30), remote("origin/only-there", 40), remote("fork/main", 1)],
  remoteNames: ["fork", "origin"],
  tags: Array.from({ length: 8 }, (_, i) => tag(`v1.${i}`, i + 1)),
  stashes: [stash(0, "On main: try wider rulers"), stash(1, "WIP on zeta: 1a2b3c4 feat: start")],
  branch: "main", head: "main".padEnd(40, "0"), merged: new Map([["main", "main".padEnd(40, "0")], ["done", "done".padEnd(40, "0")]]),
};
const names = (s) => s.rows.map((r) => r.item.name ?? r.item.ref);
const by = (list) => Object.fromEntries(list.map((s) => [s.name, s]));

test("the sections come in the order they are acted on, each with its rows in order", () => {
  const list = sections(read, { folded: { "remote:origin": false } });
  assert.deepEqual(list.map((s) => s.name), ["heads", "stashes", "remote:fork", "remote:origin", "tags"]);
  const s = by(list);
  // The branch HEAD is on, then the newest.
  assert.deepEqual(names(s.heads), ["main", "zeta", "alpha", "done"]);
  assert.deepEqual(s.heads.rows.map((r) => [r.current, r.merged]), [[true, false], [false, false], [false, false], [false, true]]);
  assert.deepEqual(names(s.stashes), ["stash@{0}", "stash@{1}"]);
  assert.deepEqual(names(s["remote:origin"]), ["origin/only-there", "origin/zeta", "origin/main"]);
  assert.deepEqual(s["remote:origin"].rows.map((r) => r.local), [false, true, true]);
  assert.equal(s["remote:origin"].title, "origin");
  // The newest tags, and the rest held back.
  assert.deepEqual(names(s.tags), ["v1.7", "v1.6", "v1.5", "v1.4", "v1.3"]);
  assert.equal(s.tags.rows.length, TAGS);
  assert.deepEqual([s.tags.total, s.tags.count, s.tags.more], [8, 8, 3]);
});

test("a remote is folded until it is opened, and a section that was folded stays so", () => {
  assert.equal(isFolded({}, "remote:origin"), true);
  assert.equal(isFolded({ "remote:origin": false }, "remote:origin"), false);
  assert.equal(isFolded({}, "heads"), false);
  const s = by(sections(read, { folded: { tags: true } }));
  assert.deepEqual([s["remote:origin"].open, s["remote:origin"].rows.length, s["remote:origin"].total], [false, 0, 3]);
  assert.deepEqual([s.tags.open, s.tags.rows.length, s.tags.more], [false, 0, 0]);
  assert.equal(s.heads.open, true);
});

test("a section with nothing in it is left out", () => {
  const list = sections({ ...read, stashes: [], tags: [], remotes: [] });
  assert.deepEqual(list.map((s) => s.name), ["heads"]);
  assert.deepEqual(sections({}), []);
});

test("a branch on HEAD's own commit, and the one HEAD is on, are not called merged", () => {
  const twin = head("twin", 50, { sha: read.head });
  const merged = new Map([...read.merged, ["twin", read.head]]);
  const s = by(sections({ ...read, heads: [...read.heads, twin], merged }));
  assert.deepEqual(s.heads.rows.filter((r) => r.merged).map((r) => r.item.name), ["done"]);
  // A branch that moved after it was found merged is on another commit: nothing is said of it.
  const moved = by(sections({ ...read, merged: new Map([["done", "elsewhere".padEnd(40, "0")]]) }));
  assert.deepEqual(moved.heads.rows.filter((r) => r.merged), []);
});

test("a filter keeps the rows with every word, opens every section and shows more tags", () => {
  assert.deepEqual(words("  Ma  ORIGIN "), ["ma", "origin"]);
  const list = sections(read, { query: "MAIN", folded: { heads: true } });
  const s = by(list);
  assert.deepEqual(list.map((x) => x.name), ["heads", "stashes", "remote:fork", "remote:origin"]);
  assert.deepEqual([s.heads.open, s.heads.count, s.heads.total], [true, 1, 4]);
  assert.deepEqual(names(s.heads), ["main"]);
  // A stash is found by its whole message, a remote's branch by its remote too.
  assert.deepEqual(names(s.stashes), ["stash@{0}"]);
  assert.deepEqual(names(by(sections(read, { query: "origin ze" }))["remote:origin"]), ["origin/zeta"]);
  // A stash without a message is found by what git wrote and by what its row says.
  assert.deepEqual(names(by(sections(read, { query: "work in progress" })).stashes), ["stash@{1}"]);
  assert.deepEqual(names(by(sections(read, { query: "wip" })).stashes), ["stash@{1}"]);
  // More than a few tags, when they are what was asked for.
  const tags = by(sections(read, { query: "v1" })).tags;
  assert.deepEqual([tags.rows.length, tags.more], [8, 0]);
  assert.deepEqual(sections(read, { query: "no such thing" }), []);
});

test("a long section is cut at MOST until it is shown whole", () => {
  const many = { heads: Array.from({ length: MOST + 20 }, (_, i) => head(`b${i}`, i)), branch: "b0" };
  const cut = sections(many)[0];
  assert.deepEqual([cut.rows.length, cut.more, cut.rows[0].item.name], [MOST, 20, "b0"]);
  const whole = sections(many, { all: { heads: true } })[0];
  assert.deepEqual([whole.rows.length, whole.more], [MOST + 20, 0]);
});

test("a stash's message is told from what git put before it", () => {
  assert.deepEqual(stashParts("On main: try wider rulers"), { text: "try wider rulers", note: "on main" });
  assert.deepEqual(stashParts("On feat/x: Discarded: all changes"), { text: "Discarded: all changes", note: "on feat/x" });
  assert.deepEqual(stashParts("WIP on zeta: 1a2b3c4 feat: start"), { text: "Work in progress", note: "on zeta, at feat: start" });
  assert.deepEqual(stashParts("WIP on (no branch): 1a2b3c4 x"), { text: "Work in progress", note: "on no branch, at x" });
  assert.deepEqual(stashParts("something else"), { text: "something else", note: "" });
  assert.deepEqual(stashParts(""), { text: "", note: "" });
});

test("the merged branches are read from a real repository", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "git-panel-refs-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // Without Git's own variables: a hook in a linked worktree gets GIT_DIR, and these commands
  // would then run against the checkout the tests are in.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const run = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=Ada Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, env, encoding: "utf8" });
    return r;
  };
  const ok = (...args) => { const r = run(...args); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const commit = (text) => { writeFileSync(join(cwd, "story.txt"), `${text}\n`); ok("add", "-A"); ok("commit", "-qm", text); };
  ok("init", "-q");
  ok("symbolic-ref", "HEAD", "refs/heads/main");
  commit("one");
  ok("branch", "behind");
  commit("two");
  ok("switch", "-qc", "ahead/of-main");
  commit("three");
  ok("switch", "-q", "main");
  const head = ok("rev-parse", "HEAD").trim(), behind = ok("rev-parse", "behind").trim();
  // Asked of the commit, not of `HEAD`: each branch found comes with its own tip.
  assert.deepEqual([...git.parseMerged(ok(...git.mergedArgs(head)))].sort(), [["behind", behind], ["main", head]]);
  assert.deepEqual([...git.parseMerged(ok(...git.mergedArgs(behind)))], [["behind", behind]]);
  assert.deepEqual([...git.parseMerged("")], []);
  assert.deepEqual([...git.parseMerged("not-an-id refs/heads/x\n")], []);
});
