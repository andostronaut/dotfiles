// node --test packages/git-panel/mods/git-panel/git.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as git from "./git.js";

// A subject, and a stash's message, written to look like a second record whose ID is an option
// of git: as records ended before, each of these made a row of its own.
const OPTION = "--output=/tmp/forged";
const subject = `innocent\x1e${OPTION}\x1fHEAD\x1fMallory\x1f1700000000\x1flooks fine`;
const message = `kept\x1e${OPTION}\x1f${OPTION}\x1f1700000000\x1flooks fine`;

test("a subject or a stash message can't make a row of its own, and every row is named by commit IDs", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "git-panel-rows-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // Without Git's own variables. A hook in a linked worktree gets GIT_DIR, and with it these
  // commands would run against the checkout the tests are in, not the folder made for them.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const run = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=Ada Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const commit = (text, value) => { writeFileSync(join(cwd, "story.txt"), value); run("add", "-A"); run("commit", "-qm", text); return run("rev-parse", "HEAD").trim(); };
  run("init", "-q", "-b", "main");
  const first = commit("First", "one\n");
  const second = commit(subject, "one\ntwo\n");
  run("tag", "v1");
  writeFileSync(join(cwd, "story.txt"), "one\ntwo\nthree\n");
  run("stash", "push", "-q", "-m", message);
  const stash = run("rev-parse", "refs/stash").trim();

  // The log: both commits and no other row, the subject whole.
  const commits = git.parseLog(run(...git.logArgs(50)));
  assert.deepEqual(commits.map((c) => [c.sha, c.parents]), [[second, [first]], [first, []]]);
  assert.equal(commits[0].subject, subject);
  assert.equal(commits[0].author, "Ada Fixture");
  assert.ok(commits[0].time > 1700000000);

  // The refs: the branch and the tag at that commit, and nothing the subject names.
  const refs = git.parseRefs(run(...git.refArgs));
  assert.deepEqual(refs.heads.map((h) => [h.name, h.sha, h.subject]), [["main", second, subject]]);
  assert.deepEqual(refs.tags.map((x) => [x.name, x.sha]), [["v1", second]]);
  assert.deepEqual(refs.remotes, []);

  // The stashes: the one stash, by its place in the list and its own ID.
  const stashes = git.parseStashes(run(...git.stashArgs));
  assert.equal(stashes.length, 1);
  assert.deepEqual([stashes[0].index, stashes[0].ref, stashes[0].sha], [0, "stash@{0}", stash]);
  assert.equal(stashes[0].subject.endsWith(message), true);

  // Whatever git printed: a row whose ID is not a commit ID is no row.
  const id = "a".repeat(40);
  assert.deepEqual(git.parseLog(`${OPTION}\x1f${id}\x1f1\x1fMallory\x1fsubject\0${id}\x1f${OPTION}\x1f1\x1fMallory\x1fsubject\0`), []);
  assert.deepEqual(git.parseLog(`${id}\x1f${id} ${OPTION}\x1f1\x1fMallory\x1fsubject\0`), []);
  assert.deepEqual(git.parseStashes(`${OPTION}\x1f${id}\x1f1\x1fsubject\0stash@{0}\x1f${OPTION}\x1f1\x1fsubject\0stash@{0} --index\x1f${id}\x1f1\x1fsubject\0`), []);
  const forgedRef = git.parseRefs(`refs/heads/x\x1f${OPTION}\x1f\x1f\x1f\x1f1\x1f\x1f\x1f\x1fsubject\0`);
  assert.deepEqual([forgedRef.heads, forgedRef.remotes, forgedRef.tags], [[], [], []]);
  for (const value of [OPTION, "HEAD", "", null, id.slice(1), `${id}^1`]) assert.equal(git.oid(value), false);
  assert.equal(git.oid(id), true);
  assert.equal(git.oid("b".repeat(64)), true);
});
