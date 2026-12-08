import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { scanMarkdownImages } from "./markdown-images.mjs";

test("standalone pictures retain their exact UTF-16 offsets across CRLF and Unicode", () => {
  const image = '![图 📷](<../images/示例%20(2).PNG> "A title")';
  const text = ["\ufeff# Start 📖", "", image, "", "![Next](./diagram_(2).webp)", "", "Finish"].join("\r\n");
  const blocks = scanMarkdownImages(text);
  const first = text.indexOf(image);
  assert.deepEqual(blocks[1], {
    type: "image", start: first, end: first + image.length, path: "../images/示例 (2).PNG", alt: "图 📷",
  });
  assert.equal(blocks[3].path, "./diagram_(2).webp");
  assert.equal(blocks[0].text, "\ufeff# Start 📖\r\n\r\n");
  assert.equal(blocks.at(-1).end, text.length);
  for (let i = 1; i < blocks.length; i++) assert.equal(blocks[i - 1].end, blocks[i].start);
});

test("the first simple link definition remains first in both text views", () => {
  const first = '[guide]: https://example.com/first "Guide"';
  const second = '[GUIDE]: https://example.com/second';
  const text = ["\ufeff# Read [the guide][guide]", first, "![Figure](img.png)", second, "See the [guide]."].join("\n\n");
  const [before, image, after] = scanMarkdownImages(text);
  const prefix = `${first}\n${second}\n\n`;
  assert.equal(before.prefixLength, prefix.length);
  assert.equal(after.prefixLength, prefix.length);
  assert.equal(before.text, "\ufeff" + prefix + text.slice(1, image.start));
  assert.equal(after.text, prefix + text.slice(image.end));
  assert.equal(before.text.indexOf("Read") - before.prefixLength, text.indexOf("Read"));
});

test("definitions whose scope needs the native parser keep the full document together", () => {
  const examples = [
    "Read [guide] or see the note[^extra].\n\n[^extra]: More detail.",
    "> [guide]:\n>   https://example.com\n>   \"A nested title\"",
    "[guide]: https://example.com\n  \"A title on another line\"",
    "[the\n guide]: https://example.com",
    "[the \\]\n guide]: https://example.com",
    "[the\n complete\n guide]: https://example.com",
    "> - [guide]: https://example.com",
    "[   ]: https://example.com",
  ];
  for (const source of examples) assert.equal(scanMarkdownImages(`![Figure](img.png)\n\n${source}`), null, source);
});

test("bracket-colon text in prose and code spans does not suppress a standalone image", () => {
  const prose = "A closing ]: in prose.\n\n- For example, `buffer[i]:` is part of this line.";
  const [before, image] = scanMarkdownImages(`${prose}\n\n![Figure](figure.png)`);
  assert.equal(before.text, `${prose}\n\n`);
  assert.equal(image.path, "figure.png");
});

test("unfinished brackets and wrapped links leave standalone images visible", () => {
  const prose = "[TODO\nreview text\n\nAn unrelated ]: in prose.\n\n[An ordinary\nwrapped link](https://example.com)";
  const [before, image] = scanMarkdownImages(`${prose}\n\n![Figure](figure.png)`);
  assert.equal(before.text, `${prose}\n\n`);
  assert.equal(image.path, "figure.png");
});

test("only possible reference definitions on long lines prevent image promotion", () => {
  const paragraph = "An ordinary description of the project. ".repeat(2000) + "[";
  const figure = "![Figure](figure.png)";
  const [before, image] = scanMarkdownImages(`[TODO\n${paragraph}\n\n${figure}`);
  assert.equal(before.text, `[TODO\n${paragraph}\n\n`);
  assert.equal(image.path, "figure.png");

  const url = "https://example.com/guide?q=" + "topic%20".repeat(1000);
  for (const label of ["[project guide]", "[project\n guide]"]) {
    assert.equal(scanMarkdownImages(`${figure}\n\n${label}: ${url}`), null);
  }
});

test("inline math and invalid backtick fence metadata do not hide later definitions", () => {
  const backtick = String.fromCharCode(96);
  const definition = "[guide]: https://example.com";
  const text = ["Read [guide].", "![Figure](figure.png)", "$$x^2$$", `${backtick.repeat(3)}bad${backtick}info`, definition].join("\n\n");
  const [before, image, after] = scanMarkdownImages(text);
  assert.equal(before.text, `${definition}\n\nRead [guide].\n\n`);
  assert.equal(image.path, "figure.png");
  assert.equal(after.text.slice(after.prefixLength), text.slice(image.end));
});

test("literal HTML requires an exact raw-text closing tag before an image is promoted", () => {
  const literal = "<pre>\n\n</pre >\n\n![Example](literal.png)\n\n</TEXTAREA>";
  const [before, image] = scanMarkdownImages(`${literal}\n\n![Figure](figure.png)`);
  assert.equal(before.text, `${literal}\n\n`);
  assert.equal(image.path, "figure.png");
});

test("fences, tables, containers, links and unsafe destinations stay in the native Markdown", () => {
  const tick = String.fromCharCode(96);
  const markdown = [
    "- ![List](list.png)\n\n  ![List paragraph](nested.png)",
    "> ![Quote](quote.png)\n>\n> ![Quote paragraph](nested.png)",
    "| Status |\n| --- |\n![Table](table.png)",
    "[![Linked](image.png)](https://example.com)",
    "![Reference][figure]",
    `${tick.repeat(4)}md\n\n![Code](ignore.png)\n\n${tick.repeat(3)}\n\n![Still code](ignore.png)\n\n${tick.repeat(4)}`,
    "~~~about~code\n\n![Tilde](ignore.png)\n\n~~~",
    "$$\n\n![Math](ignore.png)\n\n$$",
    "    ![Indented code](ignore.png)",
    "<script>\n\n![Raw block](ignore.png)\n\n</script>",
    "<!--\n\n![Image in comment](ignore.png)\n\n-->",
    `${tick}![Inline code](ignore.png)${tick}`,
    "![Setext heading](ignore.png)\n---",
    "![Vector](figure.svg)",
    "![Absolute](/absolute.png)",
    "![Encoded absolute](%2fabsolute.png)",
    "![Encoded scheme](https%3a/example.com/image.png)",
    "![Home](~/image.png)",
    "![File](file:local.png)",
    "![HTTPS](https://example.com/image.png)",
    "![Network](//example.com/image.png)",
  ].join("\n\n");
  assert.equal(scanMarkdownImages(markdown), null);
  const blocks = scanMarkdownImages(`${markdown}\n\n![Caption](local.png)`);
  assert.deepEqual(blocks.map(block => block.type), ["text", "image"]);
  assert.equal(blocks[0].text, `${markdown}\n\n`);
});

test("the first 32 images stay inline and the remaining source keeps later link definitions", () => {
  const figure = "![Figure](figure.png)";
  const extra = "![Also Figure](figure.png)";
  const definition = "[guide]: https://example.com/guide";
  const text = ["Read the [guide].", ...Array(32).fill(figure), extra, definition].join("\n\n");
  const blocks = scanMarkdownImages(text);
  const images = blocks.filter(block => block.type === "image"), tail = blocks.at(-1);
  assert.equal(images.length, 32);
  assert.ok(images.every(block => text.slice(block.start, block.end) === figure));
  assert.equal(tail.start, images.at(-1).end);
  assert.equal(tail.text.slice(tail.prefixLength), text.slice(tail.start));
  assert.ok(tail.text.includes(extra));
  assert.ok(blocks[0].text.startsWith(`${definition}\n\n`));
});

test("large definition prefixes stay in a single native view", () => {
  const definitions = Array.from({ length: 75 }, (_, i) => `[guide-${i}]: https://example.com/reference/${i}`).join("\n");
  const figure = "![Figure](figure.png)\n\n";
  assert.equal(scanMarkdownImages(figure.repeat(12) + definitions), null);
});

test("long runs of mixed blank lines retain their source range", () => {
  const before = "Start" + "\r\n\n\r".repeat(99990);
  const image = "![Figure](figure.png)";
  const text = before + image + "\r\n\r\nFinish";
  const [lead, figure, tail] = scanMarkdownImages(text);
  assert.equal(lead.text, before);
  assert.equal(figure.start, before.length);
  assert.equal(figure.end, before.length + image.length);
  assert.equal(tail.text, "\r\n\r\nFinish");
});

test("the Power Tools README displays its standalone screenshots at their original offsets", () => {
  const text = readFileSync(new URL("../../../../README.md", import.meta.url), "utf8");
  const blocks = scanMarkdownImages(text);
  const images = blocks.filter(block => block.type === "image");
  const screenshots = [...text.matchAll(/^!\[[^\n]*\]\((docs\/images\/[^()\s]+)\)$/gm)].map(match => match[1]);
  assert.ok(screenshots.length > 0);
  assert.deepEqual(images.map(image => image.path), screenshots.slice(0, 32));
  for (const image of images) assert.match(text.slice(image.start, image.end), /^!\[/);
  assert.equal(blocks[0].start, 0);
  assert.equal(blocks.at(-1).end, text.length);
  for (let i = 1; i < blocks.length; i++) assert.equal(blocks[i - 1].end, blocks[i].start);
});
