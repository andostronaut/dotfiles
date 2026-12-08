// sh.js on Windows: arguments through Git for Windows' sh.exe unchanged, and the panel's own
// scripts (ops.js) run through it the way sh.js runs them, from a Windows PATH without Git's
// /usr/bin, on paths with spaces and either slash. Elsewhere `sh` is plain `sh`, which the other
// tests use already.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
// A constant of a module, as written there: the modules import "herdr", which node can't.
const constant = (source, name) => {
  const m = new RegExp(`const ${name} = ((?:'[^']*'|\\s*\\+\\s*)+);`).exec(source);
  assert.ok(m, `${name} not found`);
  return (0, eval)(m[1]);
};
// An arrow function of a module, as written there, on one line.
const arrow = (source, name) => {
  const m = new RegExp(`const ${name} = (\\(.*\\) => .*);\\n`).exec(source);
  assert.ok(m, `${name} not found`);
  return (0, eval)(m[1]);
};

const gitSh = () => {
  const r = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
  const root = (r.stdout ?? "").trim().replace(/\\/g, "/").replace(/\/[^/]+\/libexec\/git-core\/?$/i, "");
  return [`${root}/usr/bin/sh.exe`, "C:/Program Files/Git/usr/bin/sh.exe"].find((p) => existsSync(p));
};

const windows = { skip: process.platform !== "win32" && "Windows only" };

// `sh(args)` as sh.js runs it: Git's sh.exe started from the Windows PATH, without Git Bash's
// /usr/bin. Node quotes a command line as Herdr does, by the rules Windows programs read.
const gitShell = () => {
  const SH = gitSh();
  assert.ok(SH, "Git for Windows' sh.exe");
  const source = read("sh.js");
  const BOOT = constant(source, "BOOT"), windowsArgs = arrow(source, "windowsArgs");
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|msystem)$/i.test(k)));
  env.Path = (process.env.Path ?? process.env.PATH ?? "").split(";").filter((p) => !/\\Git\\usr\\bin|\\mingw64|\/usr\/bin/i.test(p)).join(";");
  return (args, cwd) => spawnSync(SH, ["-c", BOOT, "sh", ...windowsArgs(args)], { env, cwd, encoding: "utf8" });
};

test("arguments reach Git's sh.exe unchanged on Windows", windows, (t) => {
  const run = gitShell();
  const dir = mkdtempSync(join(tmpdir(), "sh args "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "a.md"), ""); // for `*.md` to match, were the runtime to expand it
  // A pattern, quotes, backslashes (`\\server` lost one), the encoding's own `\_`, an empty
  // argument, spaces, a new line, non-ASCII.
  const args = ["*.md", "{x,y}", "it's.md", 'a"b', "\\\\server\\share\\", "C:\\dir\\", "a\\_b", "", " x  y ", "one\ntwo", "é 日本"];
  const r = run(["-c", 'for a do printf "%s|end|" "$a"; done', "sh", ...args], dir);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.split("|end|").slice(0, -1), args);
  // A Windows program started from this shell gets what looks like a POSIX path as it is.
  const node = run(["-c", 'n=$1; shift; "$n" -e "process.stdout.write(process.argv[1])" -- "$@"', "sh", process.execPath, "/api/users"]);
  assert.equal(node.stdout, "/api/users", node.stderr);
});

test("the panel's scripts run through Git's sh.exe on Windows", windows, (t) => {
  const run = gitShell();
  const ops = read("ops.js");
  const MOVE = constant(ops, "MOVE"), MAKE = constant(ops, "MAKE"), COPY = constant(ops, "COPY");
  const sh = (...args) => run(args);

  const dir = mkdtempSync(join(tmpdir(), "file explorer "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const fwd = dir.replace(/\\/g, "/");
  writeFileSync(join(dir, "a.txt"), "hello");
  writeFileSync(join(dir, "c.txt"), "x");

  assert.equal(sh("-c", MOVE, "file-explorer", `${fwd}/a.txt`, `${fwd}/b.txt`, "move").status, 0);
  assert.ok(existsSync(join(dir, "b.txt")));
  assert.equal(sh("-c", MOVE, "file-explorer", `${dir}\\b.txt`, `${dir}\\c.txt`, "move").status, 17, "never onto another file");
  assert.equal(sh("-c", MOVE, "file-explorer", `${fwd}/b.txt`, `${fwd}/B.txt`, "case").status, 0, "a change of case only");
  assert.equal(sh("-c", MAKE, "file-explorer", `${fwd}/sub`, fwd, "dir").status, 0);
  assert.equal(sh("-c", MAKE, "file-explorer", `${fwd}/sub/new.md`, `${fwd}/sub`, "file").status, 0);
  const copy = sh("-c", COPY, "file-explorer", `${fwd}/c.txt`, fwd, "c", ".txt", "1");
  assert.equal(copy.status, 0, copy.stderr);
  assert.equal(copy.stdout, "c copy.txt");
  assert.equal(sh("-c", COPY, "file-explorer", `${fwd}/sub`, `${fwd}/sub`, "sub", "", "1").status, 22, "not into itself");
  assert.equal(sh("-c", COPY, "file-explorer", `${fwd}/sub`, fwd, "sub", "", "1").status, 0);
  assert.ok(existsSync(join(dir, "sub copy", "new.md")));
});
