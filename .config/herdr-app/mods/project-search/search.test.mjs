import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "./search.js";

test("a match's path has `/` between its parts on Windows, and keeps its `\\` elsewhere", () => {
  // ripgrep's --json output for one match in `path`, then its summary. --path-separator doesn't
  // reach it: on Windows it says `./src\app\main.js`.
  const output = (path) => [
    JSON.stringify({ type: "match", data: { path: { text: path }, lines: { text: "hello\n" }, line_number: 3, submatches: [{ match: { text: "hello" }, start: 0, end: 5 }] } }),
    JSON.stringify({ data: {}, type: "summary" }),
    "",
  ].join("\n");
  assert.equal(parse(output("./src\\app\\main.js"), null, 2000, true).files[0].path, "src/app/main.js");
  assert.equal(parse(output("./src/odd\\name.js")).files[0].path, "src/odd\\name.js");
});
