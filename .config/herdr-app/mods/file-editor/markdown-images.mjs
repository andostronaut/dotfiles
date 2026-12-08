// The same raster extensions as the editor's image preview in preview.js.
const RASTER = /\.(png|jpe?g|gif|webp|bmp|ico|icns|tiff?|hei[cf]|avif)$/i;
const SCHEME = /^[a-z][a-z\d+.-]*:/i;
const BLANK = /^[ \t]*$/;
const FENCE = /^ {0,3}(\x60{3,}|~{3,}|\${2,})/;
const HTML = /^ {0,3}(<!--|<!\[CDATA\[|<\?|<![a-z]|<(?:script|pre|style|textarea)(?=[ \t>]|$))/i;
const HTML_END = { "<!--": /-->/, "<![CDATA[": /\]\]>/, "<?": /\?>/ };
const RAW_HTML_END = /<\/(?:script|pre|style|textarea)>/i;
const PATH = String.raw`(?:<([^<>\\]+)>|((?:[^\s()<>\\]|\([^\s()<>\\]*\))+))`;
const TITLE = String.raw`(?:[ \t]+(?:"[^"\\]*"|'[^'\\]*'|\([^()\\]*\)))?`;
const IMAGE = new RegExp(String.raw`^!\[([^\[\]\\]*)\]\([ \t]*` + PATH + TITLE + String.raw`[ \t]*\)[ \t]*$`);
const DEFINITION = new RegExp(String.raw`^\[([A-Za-z0-9_.: -]{1,999})\]:[ \t]*` + PATH + TITLE + String.raw`[ \t]*$`);
const DEFINITION_LABEL = String.raw`(?:\\.|[^\[\]\\])*(?:(\]:)|\\?$)`;
const DEFINITION_START = new RegExp(String.raw`^[ \t]*(?:>[ \t]*|(?:[-+*]|\d{1,9}[.)])[ \t]+)*\[` + DEFINITION_LABEL);
const DEFINITION_CONTINUATION = new RegExp("^" + DEFINITION_LABEL);
const DEFINITION_HEAD = /^[ \t]*(?:[\[>]|[-+*][ \t]|\d{1,9}[.)][ \t]|$)/;
const MAX_MARKUP_LINE = 4096;
const MAX_IMAGES = 32;
const SCAN_BUDGET_MS = 250;

function relativeRaster(destination) {
  if (SCHEME.test(destination) || /&(?:#\w+|[a-z][a-z0-9]+);/i.test(destination)) return null;
  let path = destination.split(/[?#]/, 1)[0];
  try { path = decodeURIComponent(path); } catch { /* Leave literal percent characters intact. */ }
  if (SCHEME.test(path) || /^(?:\/|~\/)|[\\\u0000-\u001f\u007f]/.test(path) || !RASTER.test(path)) return null;
  return path;
}

// Promote only single-line paragraphs whose surrounding context is clear.
// Let TextView parse every other Markdown construct in the original source.
export function scanMarkdownImages(display) {
  if (!display.includes("![")) return null;
  const breaks = /[\r\n]+/g, nextBlank = /[ \t]*(?:\r|\n|$)/y;
  const images = [], definitions = [];
  const deadline = performance.now() + SCAN_BUDGET_MS;
  let previousBlank = true, previousDefinition = false, fence = null, htmlEnd = null;
  let openDefinition = false;

  for (let offset = 0, lines = 0; offset < display.length;) {
    // Leave time for the rest of the editor's task before Herdr's interrupt.
    if ((++lines & 511) === 0 && performance.now() >= deadline) return null;
    const start = offset === 0 && display.charCodeAt(0) === 0xfeff ? 1 : offset;
    const lineBreak = breaks.exec(display);
    const end = lineBreak?.index ?? display.length;
    offset = lineBreak ? breaks.lastIndex : display.length;
    const line = display.slice(start, end);
    const separator = lineBreak?.[0] ?? "";
    const blankAfter = separator.length > (separator.startsWith("\r\n") ? 2 : 1);
    const afterBlank = previousBlank, afterDefinition = previousDefinition;
    const blank = BLANK.test(line);
    const continuing = openDefinition;
    previousBlank = blank || blankAfter;
    previousDefinition = false;
    openDefinition = false;
    if (blank) continue;

    const longLine = line.length > MAX_MARKUP_LINE;
    if (continuing) {
      // A label may include characters that would otherwise start a new block.
      if (longLine) {
        // Leave a possible closing marker or container prefix to the native parser.
        if (line.includes("]:") || /^[ \t>]/.test(line)) return null;
      } else {
        const label = DEFINITION_CONTINUATION.exec(line);
        if (label?.[1]) return null;
        openDefinition = Boolean(label && !blankAfter);
      }
    }

    if (htmlEnd) {
      if (htmlEnd.test(line)) htmlEnd = null;
      continue;
    }
    const fenceLine = FENCE.exec(line);
    if (fenceLine) {
      const marker = fenceLine[1], rest = line.slice(fenceLine[0].length);
      if (fence) {
        if (marker[0] === fence[0] && marker.length >= fence.length && BLANK.test(rest)) fence = null;
        continue;
      }
      // Backtick and math fences cannot repeat their marker in the opening line's metadata.
      if (marker[0] === "~" || !rest.includes(marker[0])) { fence = marker; continue; }
    }
    if (fence) continue;
    const html = HTML.exec(line);
    if (html) {
      const close = HTML_END[html[1].toUpperCase()] ?? (html[1].startsWith("<!") ? />/ : RAW_HTML_END);
      if (!close.test(line.slice(html[0].length))) htmlEnd = close;
      continue;
    }

    if (afterDefinition && /^[ \t]*["'(]/.test(line)) return null;
    if (longLine) {
      if (line.includes("[") && DEFINITION_HEAD.test(line.slice(0, MAX_MARKUP_LINE))) return null;
      continue;
    }
    const definition = line.includes("[") && DEFINITION_START.exec(line);
    if (definition) {
      if (!definition[1]) {
        openDefinition = !blankAfter;
        continue;
      }
      // A definition can start at a block boundary, including inside a quote or list.
      // Leave footnotes and definitions spanning multiple lines to the native view.
      if (!(afterBlank || afterDefinition) || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(line)) return null;
      if (!DEFINITION.exec(line)?.[1].trim()) return null;
      definitions.push(line);
      previousDefinition = !blankAfter;
      continue;
    }

    // Keep the remaining images inside the native text view after the last image block.
    if (images.length === MAX_IMAGES || !afterBlank || !line.startsWith("![")) continue;
    if (!blankAfter) {
      nextBlank.lastIndex = offset;
      if (!nextBlank.test(display)) continue;
    }
    const image = IMAGE.exec(line);
    if (!image) continue;
    const path = relativeRaster(image[2] ?? image[3]);
    if (!path) continue;
    images.push({ type: "image", start, end, path, alt: image[1].trim() });
  }
  if (!images.length || performance.now() >= deadline) return null;

  // TextViews have independent reference scopes. Copy the original definitions in order,
  // with a linear bound on total copied text even in documents with many images and links.
  const prefix = definitions.length ? definitions.join("\n") + "\n\n" : "";
  if (prefix.length * (images.length + 1) > Math.max(display.length, 16384)) return null;
  const blocks = [];
  function appendText(start, end) {
    if (start === end) return;
    const bom = start === 0 && display.charCodeAt(0) === 0xfeff ? 1 : 0;
    const text = display.slice(start, start + bom) + prefix + display.slice(start + bom, end);
    blocks.push({ type: "text", start, end, text, prefixLength: prefix.length });
  }
  let start = 0;
  for (const image of images) {
    appendText(start, image.start);
    blocks.push(image);
    start = image.end;
  }
  appendText(start, display.length);
  return blocks;
}
