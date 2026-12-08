import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as git from "./git.js";
import { layout as lanes } from "./lanes.js";

const source = name => new URL(`./${name}.js`, import.meta.url);

function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "git-panel-probe-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  let root = join(base, "main"), chosen = join(root, ".worktrees", "topic's checkout");
  // Without Git's own variables. A hook in a linked worktree gets GIT_DIR, and with it these
  // commands would run against the checkout the tests are in, not the folder made for them.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", CDPATH: base };
  mkdirSync(join(base, ".git")); // A relative cd to .git must ignore CDPATH.
  mkdirSync(root);
  const exec = (command, args, { cwd, on }) => {
    assert.equal(on, "test-machine");
    const result = spawnSync(command, args, { cwd, env, encoding: "utf8" });
    if (result.error) throw result.error;
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  };
  const run = (...args) => {
    const r = exec("git", args, { cwd: root, on: "test-machine" });
    assert.equal(r.code, 0, r.stderr);
  };
  run("init", "-qb", "main");
  run("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Initial", "--allow-empty");
  run("worktree", "add", "-qb", "topic", chosen);
  // The folders as Git names them. On Windows those are not the paths they were made under
  // (forward slashes, no short names), and the panel shows and watches Git's: the shell's own
  // name for the common folder there (/c/Users/...) is one Herdr can't watch.
  const said = (command, args, cwd) => {
    const r = exec(command, args, { cwd, on: "test-machine" });
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  chosen = said("git", ["rev-parse", "--show-toplevel"], chosen);
  root = said("git", ["rev-parse", "--show-toplevel"], root);
  const common = `${root}/.git`;
  return { root, chosen, common, run, exec };
}

function selected(root, chosen, exec) {
  // sh.js's `sh`, as git-guard imports it.
  const ops = functionsFrom(source("git-guard"), { exec, sh: (args, options) => exec("sh", args, options) }, ["probe", "guard"]);
  const panel = view(source("main"), { ops, git, exec, lanes });
  Object.assign(panel, {
    pin: { cwd: root, on: "test-machine" }, input: { value: () => "" }, find: { value: () => "", set_value() {} }, drafts: new Map(),
    pending: {}, bad: new Set(), choice: {}, watch() {}, survey() {}, load() {},
  });
  const folder = panel.folder();
  panel.choice[folder] = chosen;
  const { cx, settle } = events();
  const refresh = async () => { panel.refresh(cx); await settle(); };
  return { panel, folder, refresh, guard: ops.guard };
}

test("removing the selected worktree clears its saved choice and reloads the pane's checkout", async t => {
  const { root, chosen, common, exec, run } = fixture(t);
  const { panel, folder, refresh, guard } = selected(root, chosen, exec);
  await refresh();
  assert.equal(panel.root, chosen);
  assert.equal(panel.common, common);
  run("worktree", "remove", chosen);
  await refresh();
  assert.equal(panel.error, null);
  assert.equal(panel.choice[folder], undefined);
  assert.equal(panel.pending.choice, "{}");
  assert.match(await guard(chosen, "test-machine", assert.fail, { branch: "topic" }), /no longer the same Git checkout/);
  await refresh();
  assert.equal(panel.root, root);
  assert.equal(panel.common, common);
  assert.equal(panel.error, null);
});

test("a connection failure keeps the selected worktree until a refresh succeeds", async t => {
  const { root, chosen, exec } = fixture(t);
  let online = false;
  const { panel, folder, refresh } = selected(root, chosen, (...args) => {
    if (!online) throw new Error("Machine unreachable");
    return exec(...args);
  });
  await refresh();
  assert.equal(panel.error, "Machine unreachable");
  assert.equal(panel.choice[folder], chosen);
  assert.equal(panel.pending.choice, undefined);
  assert.equal(panel.bad.has(chosen), false);
  online = true;
  await refresh();
  assert.equal(panel.root, chosen);
  assert.equal(panel.error, null);
});

test("denied access reports an error and keeps the selected worktree for retry",
  { skip: (process.getuid?.() === 0 && "root bypasses directory permissions") || (process.platform === "win32" && "chmod denies nothing on Windows") }, async t => {
    const { root, chosen, exec } = fixture(t);
    const { panel, folder, refresh } = selected(root, chosen, exec);
    chmodSync(chosen, 0);
    try {
      await refresh();
      assert.match(panel.error, /Permission denied/);
      assert.equal(panel.choice[folder], chosen);
      assert.equal(panel.pending.choice, undefined);
    } finally { chmodSync(chosen, 0o700); }
    await refresh();
    assert.equal(panel.root, chosen);
    assert.equal(panel.error, null);
  });
