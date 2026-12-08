import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";

test("a home folder or the top of a disk is never searched for repositories, on Windows too", async () => {
  const searched = async (home, dir) => {
    let asked = false;
    const sh = async () => { asked = true; return { code: 0, stdout: "", stderr: "" }; };
    const host = { home: () => home, sh, exec: assert.fail, shared() {}, setShared() {}, READ: [], parseStatus() {}, guard() {}, probe() {} };
    await functionsFrom(new URL("./ops.js", import.meta.url), host, ["below"]).below(dir, null, 5);
    return asked;
  };
  for (const dir of ["/", "/root", "/Users/me/", "/home/other"]) assert.equal(await searched("/Users/me", dir), false, dir);
  for (const dir of ["C:\\", "C:", "c:/users/ME/", "C:\\Users\\other", "\\\\server\\share\\"]) assert.equal(await searched("C:\\Users\\me", dir), false, dir);
  for (const dir of ["/Users/me/dev", "C:/Users/me/dev", "D:/work", "//server/share/project"]) assert.equal(await searched("/Users/me", dir), true, dir);
});
