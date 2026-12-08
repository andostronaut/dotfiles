import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as match from "./match.js";

function fixture(t) {
  // The long name: on Windows the temp folder can be an 8.3 one (RUNNER~1), and git says the other.
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "go-to-file-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

// Herdr's exec, by node: the program and its arguments as they are, no shell between.
async function exec(command, args, options) {
  const res = spawnSync(command, args, { cwd: options.cwd, env: options.env ?? process.env, encoding: "utf8", timeout: options.timeout });
  if (res.error) throw res.error;
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}
// The mod's sh.js, as on this computer: plain `sh`, and on Windows Git's sh.exe the way Herdr
// starts it, which keeps a pattern's `\`, `[` and `$` and the `/` that rg is given intact.
const local = functionsFrom(new URL("./sh.js", import.meta.url), {
  exec, settings: () => ({}), window: () => ({ platform: process.platform === "win32" ? "windows" : process.platform }),
}, ["sh"]);

// Run the actual shell pipeline locally while passing a machine name to
// exercise the remote limits. Count the bytes it would send over SSH.
// `took`: how long the reply takes (ms), by the clock the listing reads.
async function list(cwd, on, terms, { env = process.env, whole = false, took = 0 } = {}) {
  let bytes, now = 0;
  // Another machine's listing runs here: sh.js would take `on` for a Unix machine's.
  const sh = async (args, options) => {
    const done = await local.sh(args, { ...options, on: undefined, env });
    bytes = Buffer.byteLength(done.stdout);
    now += took;
    return done;
  };
  const ops = functionsFrom(new URL("./ops.js", import.meta.url), { exec, sh, match, Date: { now: () => now } }, ["list"]);
  const result = await ops.list(cwd, on, terms, whole);
  assert.equal(result.error, undefined, result.error);
  return { ...result, bytes };
}

// More files than a sample holds, in the order the listing sorts them.
function many(root) {
  const names = Array.from({ length: 2000 }, (_, i) => `file-${String(i).padStart(4, "0")}-${"x".repeat(40)}.txt`);
  for (const name of names) writeFileSync(join(root, name), "");
  return names;
}

test("a remote project starts as a sample, and is listed whole when asked or on this computer", async t => {
  const root = fixture(t), names = many(root);
  const sample = await list(root, "remote");
  assert.ok(sample.paths.length > 0 && sample.paths.length < names.length);
  // The first files by name, whatever order ripgrep found them in.
  assert.deepEqual(sample.paths, names.slice(0, sample.paths.length));
  assert.equal(sample.cut, true);
  assert.ok(sample.bytes <= 48 * 1024);
  const whole = await list(root, "remote", [], { whole: true });
  assert.deepEqual(whole.paths, names);
  assert.equal(whole.cut, false);
  const local = await list(root, null);
  assert.deepEqual(local.paths, names);
  assert.equal(local.cut, false);
});

test("the whole list is worth fetching only over a link fast enough for it", async t => {
  const root = fixture(t);
  many(root);
  assert.equal((await list(root, "remote", [], { took: 100 })).fill, true);
  assert.equal((await list(root, "remote", [], { took: 2000 })).fill, false);
  // A project the sample holds whole has nothing more to fetch.
  const small = fixture(t);
  writeFileSync(join(small, "only.txt"), "");
  const all = await list(small, "remote");
  assert.equal(all.cut, false);
  assert.equal(all.fill, false);
});

test("a sample without its count, or of a project too big to list, is not filled", async () => {
  const sample = async stderr => {
    const exec = async () => ({ code: 0, stdout: "\n\n./a.txt\n./b.txt\n\n", stderr });
    const sh = (args, options) => exec("sh", args, options);
    const ops = functionsFrom(new URL("./ops.js", import.meta.url), { exec, sh, match, Date: { now: () => 0 } }, ["list"]);
    return ops.list("/r", "remote");
  };
  const whole = await sample("go-to-file:all 2 14\n");
  assert.equal(whole.cut, false);
  assert.equal(whole.fill, false);
  const more = await sample("go-to-file:all 900 40000\n");
  assert.equal(more.cut, true);
  assert.equal(more.fill, true);
  const big = await sample(`go-to-file:all ${match.MOST + 1} 900000\n`);
  assert.equal(big.cut, true);
  assert.equal(big.fill, false);
  const unknown = await sample("");
  assert.equal(unknown.cut, true);
  assert.equal(unknown.fill, false);
});

test("remote search preserves strong matches within the byte cap", async t => {
  const root = fixture(t);
  for (let i = 0; i < 320; i++) {
    const dir = join(root, String(i).padStart(3, "0") + "x".repeat(220));
    mkdirSync(dir);
    writeFileSync(join(dir, "r-e-a-d-m-e.md"), "");
  }
  writeFileSync(join(root, "README.md"), "");
  const found = await list(root, "remote", ["readme.md"]);
  assert.ok(found.bytes <= 48 * 1024);
  assert.equal(found.cut, true);
  assert.ok(found.paths.length <= 256);
  assert.ok(found.paths.every(path => path.endsWith(".md")), "no truncated filenames");
  const ranked = match.rank(match.index(found.paths), ["readme.md"]);
  assert.equal(found.paths[ranked.rows[0]], "README.md");
});

test("remote search preserves a Unicode case-insensitive filename behind the candidate cap", async t => {
  const root = fixture(t);
  // Force enumeration to put every fuzzy match before the literal match.
  const config = join(root, "rg.conf");
  writeFileSync(config, "--sort=path\n");
  const env = { ...process.env, RIPGREP_CONFIG_PATH: config };
  mkdirSync(join(root, "a-fuzzy"));
  mkdirSync(join(root, "z-nested"));
  for (let i = 0; i < 320; i++) writeFileSync(join(root, "a-fuzzy", `α-β-${i}.txt`), "");
  writeFileSync(join(root, "z-nested", "ΑΒ.txt"), "");
  const found = await list(root, "remote", ["αβ.txt"], { env });
  assert.equal(found.cut, true);
  assert.equal(found.paths.length, 256);
  const ranked = match.rank(match.index(found.paths), ["αβ.txt"]);
  assert.equal(found.paths[ranked.rows[0]], "z-nested/ΑΒ.txt");
});

test("a small remote Git project keeps its scope, ignore rules and literal search", async t => {
  const root = fixture(t), src = join(root, "src");
  mkdirSync(src);
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: root }).status, 0);
  writeFileSync(join(root, ".gitignore"), "ignored.txt\n");
  writeFileSync(join(root, "ignored.txt"), "");
  writeFileSync(join(src, "sample$name[1].txt"), "");
  const inventory = await list(src, "remote");
  assert.equal(resolve(inventory.root), root);
  assert.equal(inventory.cut, false);
  assert.deepEqual(inventory.paths, [".gitignore", "src/sample$name[1].txt"]);
  const found = await list(src, "remote", ["sample$name[1].txt"]);
  assert.deepEqual(found.paths, ["src/sample$name[1].txt"]);
  assert.deepEqual((await list(src, "remote", ["missing-file"])).paths, []);
});

test("old replies do not replace the current query, and changing the line reuses results", async () => {
  const inflight = [], timers = [];
  const ops = { list: (_root, _on, terms) => new Promise(resolve => inflight.push({ terms, resolve })) };
  const popup = view(new URL("./main.js", import.meta.url), { match, ops });
  const { cx, settle } = events();
  cx.timer = { after: (_delay, fn) => timers.push(fn) };
  let text = "old";
  Object.assign(popup, {
    input: { value: () => text }, ix: match.index([]), on: "remote", cut: true, turn: 0,
    at: 0, lately: [], late: new Set(), scroll: { scroll_to_item() {} },
  });
  popup.ask(cx);
  text = "new";
  popup.typed(cx);
  timers.shift()(cx);
  assert.equal(inflight.length, 1);
  inflight[0].resolve({ error: "outdated request timed out" });
  // Let the VM-hosted view consume the reply and start its queued request.
  await new Promise(resolve => setImmediate(resolve));
  assert.notEqual(popup.error, "outdated request timed out");
  assert.deepEqual(inflight[1].terms, ["new"]);
  text = "new:2:5";
  popup.typed(cx);
  assert.equal(timers.length, 0);
  inflight[1].resolve({ paths: ["new.txt"], cut: false });
  await settle();
  assert.equal(popup.rows[0].path, "new.txt");
});

// A popup whose listings are answered by hand: { popup, calls, timers, cx, settle, type }.
function remotePopup(more = {}) {
  const calls = [], timers = [];
  const ops = {
    list: (...args) => new Promise(resolve => calls.push({ args, resolve })),
    key: () => "project", recent: () => [], under: (root, path) => `${root}/${path}`,
  };
  const popup = view(new URL("./main.js", import.meta.url), { match, ops });
  const { cx, settle } = events();
  cx.timer = { after: (_delay, fn) => timers.push(fn) };
  let text = "";
  Object.assign(popup, {
    input: { value: () => text }, from: { cwd: "/r", on: "remote", file: null }, on: "remote", root: "/r",
    turn: 0, at: 0, rows: [], lately: [], late: new Set(), scroll: { scroll_to_item() {} }, ...more,
  });
  // What is typed, and the pause after it.
  const type = to => { text = to; popup.typed(cx); while (timers.length) timers.shift()(cx); };
  // Let the VM-hosted view consume a reply.
  const turn = () => new Promise(resolve => setImmediate(resolve));
  return { popup, calls, timers, cx, settle, type, turn, says: () => popup.status(match.parse(text)) };
}

test("over a fast link the whole list follows the sample, and is then searched here", async () => {
  const { popup, calls, cx, settle, type, turn, says } = remotePopup();
  popup.load(cx);
  calls[0].resolve({ root: "/r", paths: ["a.txt"], cut: true, fill: true });
  await turn();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].args[2].length, 0);
  assert.equal(calls[1].args[3], true);
  // The machine is not asked while its list is on the way.
  type("read");
  assert.equal(calls.length, 2);
  assert.equal(says(), "Looking…");
  calls[1].resolve({ root: "/r", paths: ["a.txt", "src/reader.js", "src/readme.md"], cut: false });
  await settle();
  assert.equal(popup.cut, false);
  assert.deepEqual(Array.from(popup.rows, r => r.path).sort(), ["src/reader.js", "src/readme.md"]);
  type("readm");
  assert.equal(calls.length, 2);
  assert.equal(popup.rows[0].path, "src/readme.md");
  assert.equal(says(), "1 match");
});

test("a whole list that does not come leaves the sample, and the machine is asked", async () => {
  const { popup, calls, cx, settle, type, turn } = remotePopup();
  popup.load(cx);
  calls[0].resolve({ root: "/r", paths: ["a.txt"], cut: true, fill: true });
  await turn();
  type("read");
  calls[1].resolve({ error: "Listing the files took too long" });
  await turn();
  assert.equal(popup.cut, true);
  assert.equal(popup.error ?? null, null);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2].args[2], ["read"]);
  calls[2].resolve({ paths: ["src/readme.md"], cut: false });
  await settle();
  assert.equal(popup.rows[0].path, "src/readme.md");
});

test("the last answer stays on screen while the next is awaited", async () => {
  const sample = match.index(["a.txt", "b.txt"]);
  const { popup, calls, settle, type, says } = remotePopup({ ix: sample, pool: sample, cut: true });
  type("re");
  calls[0].resolve({ paths: ["src/reader.js", "src/readme.md", "src/render.js"], cut: false });
  await settle();
  assert.equal(popup.rows.length, 3);
  assert.equal(says(), "3 matches");
  // One more letter: narrowed at once from the answer at hand, and the machine is asked again.
  type("rea");
  assert.deepEqual(Array.from(popup.rows, r => r.path).sort(), ["src/reader.js", "src/readme.md"]);
  assert.equal(says(), "Looking…");
  assert.deepEqual(calls[1].args[2], ["rea"]);
});
