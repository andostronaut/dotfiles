import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import { oid, sourceEnds } from "./review.js";

const script = new URL("./images.js", import.meta.url);
const { sides } = functionsFrom(script, { oid, sourceEnds }, ["sides"]);
const old = "1".repeat(40), tip = "2".repeat(40);

test("each image revision comes from the selected comparison", () => {
  const sources = (source, mark, group, range, step) => Array.from(
    sides(source, { path: "new.png", from: step?.from, mark }, group, range, step), s => s.spec);
  const work = { kind: "work" };
  assert.deepEqual(sources(work, "M", "staged"), ["HEAD:new.png", ":0:new.png"]);
  assert.deepEqual(sources(work, "M", "unstaged"), [":0:new.png", null]);
  assert.deepEqual(sources(work, "U", "unstaged"), [null]);
  assert.deepEqual(sources(work, "D", "unstaged"), [":0:new.png"]);
  assert.deepEqual(sources({ kind: "commit", sha: tip }, "A"), [tip + ":new.png"]);
  assert.deepEqual(sources({ kind: "stash", sha: tip }, "U", "untracked"), [tip + "^3:new.png"]);
  assert.deepEqual(sources({ kind: "stash", sha: tip }, "D"), [tip + "^1:new.png"]);
  assert.deepEqual(sources({ kind: "branch" }, "M", "files", { from: old, tip }), [old + ":new.png", tip + ":new.png"]);
  assert.deepEqual(sources({ kind: "compare", from: old, to: tip }, "M"), [old + ":new.png", tip + ":new.png"]);
  assert.deepEqual(sources({ kind: "history" }, "R", "files", null, { sha: tip, parent: old, from: "old.png" }),
    [old + ":old.png", tip + ":new.png"]);
  assert.deepEqual(sources({ kind: "history" }, "M", "files", null, {}), ["HEAD:new.png", null]);
});

test("binary bytes survive index and working reads, refresh and cache cleanup", async t => {
  const root = await mkdtemp(join(tmpdir(), "image-diff-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const run = (command, args) => {
    const r = spawnSync(command, args, { cwd: root, env, encoding: "utf8" });
    if (r.error) throw r.error;
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const { sh } = functionsFrom(new URL("./sh.js", import.meta.url), {
    exec: async (command, args) => run(command, args),
    window: () => ({ platform: process.platform === "win32" ? "windows" : process.platform }), settings: () => ({}),
  }, ["sh"]);
  const path = "art/two [1]'s.png", file = join(root, path);
  await mkdir(join(root, "art"));
  const before = Buffer.from([255, 0, 3]), after = Buffer.from([255, 0, 4]);
  assert.equal(run("git", ["init", "-q"]).code, 0);
  await writeFile(file, before);
  assert.equal(run("git", ["add", "--", path]).code, 0);
  await writeFile(file, after);
  const { load, discard } = functionsFrom(script, {
    oid, Buffer, mkdir, unlink, writeFile, appHome: () => root, window: () => ({ platform: "macos" }),
    sh: async (args, opts) => { assert.equal(opts.cwd, root); assert.equal(opts.on, "fixture"); return sh(args, { cwd: root }); },
    exec: async (cmd, args) => {
      assert.equal(cmd, "sips");
      if (args.includes("--out")) await copyFile(args.at(-3), args.at(-1));
      return { code: 0, stdout: "format: png\npixelWidth: 3\npixelHeight: 1" };
    },
  }, ["load", "discard"]);
  const req = { root, on: "fixture" };
  const [left, right] = sides({ kind: "work" }, { path, mark: "M" }, "unstaged");
  const a = await load(req, path, left), b = await load(req, path, right);
  assert.ok(a.asset, a.error); assert.ok(b.asset, b.error);
  assert.deepEqual(await readFile(join(root, a.asset)), before);
  assert.deepEqual(await readFile(join(root, b.asset)), after);
  assert.equal(await load(req, path, right, b), b);
  await writeFile(file, before);
  const c = await load(req, path, right, b);
  assert.equal(c.id, a.id);
  assert.notEqual(c.asset, b.asset);
  await writeFile(file, Buffer.alloc(5 * 1024 * 1024 + 1));
  assert.match((await load(req, path, right)).error, /5 MiB/);
  await discard([a, b, c]);
  assert.deepEqual(await readdir(join(root, "data", "git-diff")), []);
});

test("Slider cycles only for a decoded pair and clips the images at the pointer across zoom levels", () => {
  const handlers = {}, dimensions = [];
  function element() {
    const node = new Proxy({}, { get: (_, method) => (...args) => {
      if (method.startsWith("on_")) handlers[method] = args.at(-1);
      return node;
    } });
    return node;
  }
  const pane = view(new URL("./main.js", import.meta.url), {
    review: { sourceKey: () => "work" }, settings: () => ({ zoom: 2 }), div: element, h_flex: element, v_flex: element,
    image: asset => ({ w: width => ({ h: height => { dimensions.push([asset, width, height]); return element(); } }) }),
  });
  const pictures = [{ asset: "old", width: 400, height: 100 }, { asset: "new", width: 200, height: 200 }];
  Object.assign(pane, { cur: { path: "example.png" }, pending: {}, mode: "split", doc: { pictures } });
  const cx = { notify() {}, stop_propagation() {} };
  pane.command("mode", cx);
  assert.equal(pane.layout(), "slider");
  pane.slider({}, pictures, 200, 150);
  assert.deepEqual(dimensions, [["new", 100, 100], ["old", 200, 50]]);
  const position = x => ({ local_position: { x }, bounds: { width: 400 }, pressed_button: "left" });
  handlers.on_mouse_down(position(100), cx);
  assert.equal(pane.reveal, 0.25);
  handlers.on_window_mouse_move(position(480), cx);
  assert.equal(pane.reveal, 1);
  handlers.on_window_mouse_move(position(-15), cx);
  assert.equal(pane.reveal, 0);
  handlers.on_window_mouse_up(position(-15), cx);
  handlers.on_window_mouse_move(position(100), cx);
  assert.equal(pane.reveal, 0);
  for (const doc of [{}, { pictures: pictures.slice(1) }, { pictures: [pictures[0], { error: "unreadable" }] }]) {
    pane.doc = doc;
    assert.equal(pane.layout(), "split");
    pane.command("slider", cx);
    assert.equal(pane.layout(), "split");
  }
  pane.doc = { pictures };
  assert.equal(pane.layout(), "slider");
  pane.command("mode", cx);
  assert.equal(pane.layout(), "unified");
  assert.equal(pane.pending.imageSlider, "false");
});
