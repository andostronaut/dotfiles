import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import { READ, parseStatus } from "./git.js";

const source = name => new URL(`./${name}.js`, import.meta.url);
const fixture = (t) => {
  let root = realpathSync(mkdtempSync(join(tmpdir(), "git-panel-discard-")));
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
  const git = (...args) => {
    const r = exec("git", args, { cwd: root });
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  const put = (path, contents) => writeFileSync(join(root, path), contents + "\n");
  git("init", "-b", "main");
  // The checkout as Git names it. On Windows that is not the path the folder was made under
  // (forward slashes, no short names), and the guard compares with Git's.
  root = git("rev-parse", "--show-toplevel");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  put(".gitignore", "ignored.txt\ntracked.txt/ignored-replacement");
  put("tracked.txt", "original");
  git("add", ".");
  git("commit", "-m", "Initial");
  const expect = { branch: "main", refs: [["HEAD", git("rev-parse", "HEAD")]] };
  // sh.js's `sh`, as the modules import it: here `sh` is on the PATH of the shell running the tests.
  const sh = (args, options) => exec("sh", args, options);
  const { guard, probe } = functionsFrom(source("git-guard"), { exec, sh }, ["guard", "probe"]);
  const { perform } = functionsFrom(source("ops"), { exec, sh, READ, parseStatus, guard, probe }, ["perform"]);
  return {
    root, git, put,
    discard: includeUntracked => perform({ op: "discard-all", root, on: null, expect, includeUntracked }),
  };
};

for (const includeUntracked of [false, true]) {
  test(`Discard All is recoverable with untracked files ${includeUntracked ? "included" : "excluded"}`, async (t) => {
    const { root, git, put, discard } = fixture(t);
    put("tracked.txt", "staged");
    git("add", "tracked.txt");
    put("tracked.txt", "unstaged");
    put("added.txt", "new staged file");
    git("add", "added.txt");
    put("untracked.txt", "untracked contents");
    put("ignored.txt", "ignored contents");

    assert.equal((await discard(includeUntracked)).note, "Kept as a stash");
    assert.match(git("stash", "list", "--format=%s"), /^On main: Discarded: all changes$/);
    assert.equal(git("status", "--short"), includeUntracked ? "" : "?? untracked.txt");
    assert.equal(readFileSync(join(root, "tracked.txt"), "utf8"), "original\n");
    assert.equal(readFileSync(join(root, "ignored.txt"), "utf8"), "ignored contents\n");
    assert.equal(existsSync(join(root, "untracked.txt")), !includeUntracked);

    git("stash", "apply", "--index");
    assert.equal(git("show", ":tracked.txt"), "staged");
    assert.equal(readFileSync(join(root, "tracked.txt"), "utf8"), "unstaged\n");
    assert.equal(git("show", ":added.txt"), "new staged file");
    assert.equal(readFileSync(join(root, "untracked.txt"), "utf8"), "untracked contents\n");
  });
}

test("the untracked-only case is a no-op until explicitly included", async (t) => {
  const { git, put, discard } = fixture(t);
  put("untracked.txt", "keep me");
  assert.equal((await discard(false)).note, "No changes to discard");
  assert.equal(git("stash", "list"), "");
  assert.equal(git("status", "--short"), "?? untracked.txt");
  assert.equal((await discard(true)).note, "Kept as a stash");
  assert.equal(git("status", "--short"), "");
  git("stash", "apply");
  assert.equal(git("status", "--short"), "?? untracked.txt");
});

test("Discard All refuses a moved HEAD on the same branch", async (t) => {
  const { git, put, discard } = fixture(t);
  git("commit", "--allow-empty", "-m", "New tip");
  put("tracked.txt", "keep me");
  assert.match((await discard(true)).error, /HEAD is not what it was/);
  assert.equal(git("stash", "list"), "");
  assert.match(git("diff"), /\+keep me/);
});

test("Discard All protects a replacement for a staged deletion", async (t) => {
  const { root, git, put, discard } = fixture(t);
  git("rm", "tracked.txt");
  put("tracked.txt", "untracked replacement");
  for (const includeUntracked of [false, true]) {
    assert.match((await discard(includeUntracked)).error, /would overwrite “tracked.txt”/);
    assert.equal(readFileSync(join(root, "tracked.txt"), "utf8"), "untracked replacement\n");
    assert.equal(git("stash", "list"), "");
  }
});

test("Discard All protects ignored files under a deleted tracked path", async (t) => {
  const { root, git, put, discard } = fixture(t);
  rmSync(join(root, "tracked.txt"));
  mkdirSync(join(root, "tracked.txt"));
  put("tracked.txt/ignored-replacement", "ignored contents");
  assert.match((await discard(true)).error, /would overwrite “tracked.txt\/ignored-replacement”/);
  assert.equal(readFileSync(join(root, "tracked.txt/ignored-replacement"), "utf8"), "ignored contents\n");
  assert.equal(git("stash", "list"), "");
});

test("Discard All uses the same repository-wide confirmation from each changed file", () => {
  let overlay;
  const openOverlay = data => { overlay = data; };
  const { rows, any, height } = functionsFrom(source("menu"), { openOverlay }, ["rows", "any", "height"]);
  const panel = view(source("main"), { openOverlay, any, height, focused: () => ({ tab: "test" }) });
  Object.assign(panel, {
    root: "/repo", on: "machine", status: {
      branch: "main", oid: "tip", staged: [{ mark: "M" }], unstaged: [{ mark: "M" }, { mark: "U" }],
    },
  });
  const file = (attrs = {}) => ({ kind: "file", path: "file.txt", mark: "M", work: true, ...attrs });
  const options = (data) => {
    panel.menu(data);
    return rows(overlay.props.menu);
  };
  const action = (rows, label) => rows.find(row => row.label === label);
  const unstaged = options(file());
  assert.ok(action(unstaged, "Discard Changes…"));
  const staged = options(file({ staged: true }));
  assert.ok(action(staged, "Unstage"));
  assert.ok(!action(staged, "Discard Changes…"));

  for (const choices of [unstaged, staged, options(file({ mark: "U" }))]) {
    action(choices, "Discard All…").act();
    const { request, title, untrackedOnly } = overlay.props.confirm;
    assert.match(title, /all changes in this repository/);
    assert.equal(request.op, "discard-all");
    assert.equal(request.root, "/repo");
    assert.equal(request.on, "machine");
    assert.equal(request.path, undefined);
    assert.equal(request.expect.refs[0][1], "tip");
    assert.equal(untrackedOnly, false);
  }
  assert.ok(!action(options(file({ work: false })), "Discard All…"));

  panel.status.staged = [];
  panel.status.unstaged = [{ mark: "U" }];
  action(options(file({ mark: "U" })), "Discard All…").act();
  assert.equal(overlay.props.confirm.untrackedOnly, true);
});

test("the work menu opens a confirmation that opts into untracked files per request", () => {
  let overlay, toggle, keydown, requested;
  const make = () => {
    const el = new Proxy({}, { get: (_target, method) => (...args) => {
      if (method === "when" && args[0]) args[1](el);
      if (method === "on_key_down") keydown = args[0];
      if (method === "on_change") toggle = args[0];
      return el;
    } });
    return el;
  };
  const cx = { focus_handle: () => ({ focus() {} }), stop_propagation() {}, notify() {} };
  const host = { div: make, h_flex: make, v_flex: make, svg: make, Checkbox: { new: make },
    theme: () => ({}), closeOverlay() {}, openOverlay: data => { overlay = data; },
    ops: { request: data => { requested = data; } } };
  const menu = view(source("menu"), { ...host, props: () => ({ menu: {
    kind: "work", root: "/repo", on: "machine", branch: "main", head: "tip", staged: 1, unstaged: 1,
  } }) });
  menu.init(cx);
  menu.render();
  keydown({ key: "up" }, cx);
  keydown({ key: "enter" }, cx);
  assert.equal(overlay.kind, "dialog");
  assert.equal(overlay.props.confirm.button, "Discard All");
  assert.equal(requested, undefined);

  const open = (extra = {}) => {
    const confirm = view(source("confirm"), { ...host, props: () => ({ confirm: { ...overlay.props.confirm, ...extra } }) });
    confirm.init(cx);
    confirm.render();
  };
  open();
  keydown({ key: "enter" }, cx);
  assert.equal(requested.root, "/repo");
  assert.equal(requested.on, "machine");
  assert.equal(requested.op, "discard-all");
  assert.equal(requested.includeUntracked, false);

  open();
  toggle(true, cx);
  keydown({ key: "enter" }, cx);
  assert.equal(requested.includeUntracked, true);

  requested = undefined;
  open({ untrackedOnly: true });
  keydown({ key: "enter" }, cx);
  assert.equal(requested, undefined);
  toggle(true, cx);
  keydown({ key: "enter" }, cx);
  assert.equal(requested.includeUntracked, true);
});
