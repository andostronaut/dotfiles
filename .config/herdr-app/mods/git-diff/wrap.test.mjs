import assert from "node:assert/strict";
import test from "node:test";
import { appendRow, clipPieces, logicalRow, wrapEnds } from "./wrap.js";
import { showLine } from "./diff.js";

function parts(text, columns) {
  const ends = wrapEnds(text, columns);
  return ends ? ends.map((end, i) => text.slice(ends[i - 1] ?? 0, end)) : [text];
}

test("wraps at a nearby space or inside a long token without dropping indentation or spaces", () => {
  assert.deepEqual(parts("  alpha beta gamma", 9), ["  alpha ", "beta ", "gamma"]);
  assert.deepEqual(parts("abcdefghij", 4), ["abcd", "efgh", "ij"]);
  assert.deepEqual(parts(showLine("\tabcd"), 5), ["    ", "abcd"]);
  assert.deepEqual(parts("fits", 4), ["fits"]);
});

test("fits wide text without splitting accents, emoji sequences or surrogate pairs", () => {
  assert.deepEqual(parts("ab你好cd", 4), ["ab你", "好cd"]);
  assert.deepEqual(parts("a👩🏽‍💻b🇮🇹c", 2), ["a", "👩🏽‍💻", "b", "🇮🇹", "c"]);
  assert.deepEqual(parts("ae\u0301b", 2), ["ae\u0301", "b"]);
});

test("split rows stay aligned and each continuation maps back to its logical row", () => {
  const plan = { starts: [0], ends: [] };
  appendRow(plan, { kind: "hunk" }, true, 4);
  appendRow(plan, { left: { text: "abcdefghij" }, right: { text: "12345" } }, true, 4);
  appendRow(plan, { left: null, right: { text: "x" } }, true, 4);
  assert.deepEqual(plan, { starts: [0, 1, 4, 5], ends: [null, [[4, 8, 10], [4, 5]], null] });
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => logicalRow(plan.starts, i)), [0, 1, 1, 1, 2]);
});

test("clips styled pieces at visual breaks without changing their marks", () => {
  const pieces = [{ text: "let ", tone: "keyword" }, { text: "someLongName", marked: true }, { text: " = 2" }];
  assert.deepEqual(clipPieces(pieces, 0, 8), [{ text: "let ", tone: "keyword" }, { text: "some", marked: true }]);
  assert.deepEqual(clipPieces(pieces, 8, 18), [{ text: "LongName", marked: true }, { text: " =" }]);
});
