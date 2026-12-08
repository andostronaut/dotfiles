import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { find, markdownLinks, previewHighlights } from "./edit.js";
import { scanMarkdownImages } from "./markdown-images.mjs";

const source = readFileSync(new URL("../../../../README.md", import.meta.url), "utf8");
const links = markdownLinks(source);
const display = links?.text ?? source;
const blocks = scanMarkdownImages(display);

test("the Markdown highlight limit applies to the document and keeps a later active match", () => {
  const { matches } = find(source, "e", {});
  const active = matches.findIndex((match, i) => i > 300 && blocks.some(block =>
    block.type === "text" && block.start <= (links?.start(match.start) ?? match.start)
      && block.end >= (links?.end(match.end) ?? match.end)));
  assert.ok(active > 300);
  const indexed = previewHighlights(blocks, matches, active, 300, links);
  const eligible = [...matches.slice(0, 300), matches[active]];
  for (const block of blocks.filter(block => block.type === "text")) {
    const expected = eligible.map(match => ({
      start: Math.max(block.start, links?.start(match.start) ?? match.start),
      end: Math.min(block.end, links?.end(match.end) ?? match.end),
      active: match === matches[active],
    })).filter(mark => mark.start < mark.end);
    assert.deepEqual(indexed.get(block.start) ?? [], expected);
  }
});

test("a match spanning an image highlights only the adjacent text", () => {
  const i = blocks.findIndex((block, i) => block.type === "image" &&
    blocks[i - 1]?.type === "text" && blocks[i + 1]?.type === "text");
  assert.ok(i > 0);
  const image = blocks[i];
  const start = image.start - 1, end = image.end + 1;
  const before = links?.source(start) ?? start, after = links?.source(end) ?? end;
  const { matches } = find(source, source.slice(before, after), {});
  const active = matches.findIndex(match => match.start === before);
  assert.ok(active >= 0);
  const indexed = previewHighlights(blocks, matches, active, 300, links);
  assert.deepEqual(indexed.get(blocks[i - 1].start), [{ start, end: image.start, active: true }]);
  assert.deepEqual(indexed.get(blocks[i + 1].start), [{ start: image.end, end, active: true }]);
});
