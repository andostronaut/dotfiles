// Visual lines, expressed as UTF-16 offsets into the original displayed line.
// The monospace estimate gives wide CJK glyphs and emoji two cells. Keep common
// combining sequences and joined emoji intact, even when Intl is unavailable.
const ASCII = /^[\x20-\x7e]*$/;
const WIDE = /[\u1100-\u115f\u2329\u232a\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}\p{Emoji_Presentation}\uFE0F\u20E3]/u;
const EXTEND = /[\p{Grapheme_Extend}\p{Emoji_Modifier}]/u;
const CLUSTER = /(?:\p{Regional_Indicator}{2}|[^\u200d][\p{Grapheme_Extend}\p{Emoji_Modifier}]*(?:\u200d[^\u200d][\p{Grapheme_Extend}\p{Emoji_Modifier}]*)*|\u200d)/gu;

export function wrapEnds(text, columns) {
  if (!text || text.length <= columns / 2) return null;
  const ends = [];
  if (ASCII.test(text)) {
    let start = 0;
    while (text.length - start > columns) {
      const limit = start + columns;
      const space = text.lastIndexOf(" ", limit - 1);
      // Avoid a nearly empty continuation before a long, unbroken token.
      start = space + 1 >= start + columns / 2 ? space + 1 : limit;
      ends.push(start);
    }
  } else {
    let start = 0, used = 0, space = 0, atSpace = 0;
    for (const match of text.matchAll(CLUSTER)) {
      const glyph = match[0], at = match.index;
      const width = WIDE.test(glyph) ? 2 : EXTEND.test(glyph[0]) || glyph === "\u200d" ? 0 : 1;
      if (used + width > columns && at > start) {
        const keep = space > start && atSpace >= columns / 2 && used - atSpace + width <= columns;
        start = keep ? space : at;
        used = keep ? used - atSpace : 0;
        ends.push(start);
      }
      used += width;
      if (glyph === " ") { space = at + 1; atSpace = used; }
    }
  }
  if (!ends.length) return null;
  ends.push(text.length);
  return ends;
}

// Each visual fragment keeps the identity of its logical diff row. A split
// pair reserves enough fragments for its longer side before the next pair.
export function appendRow(plan, row, split, columns) {
  const left = wrapEnds(split ? row.left?.text : row.text, columns);
  const right = split && row.right?.text !== row.left?.text ? wrapEnds(row.right?.text, columns) : left;
  const size = Math.max(left?.length ?? 1, right?.length ?? 1);
  plan.ends.push(size > 1 ? [left, right] : null);
  plan.starts.push(plan.starts[plan.starts.length - 1] + size);
}

export function logicalRow(starts, visual) {
  let low = 0, high = starts.length - 1;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (starts[mid] <= visual) low = mid;
    else high = mid;
  }
  return low;
}

// Reuse the original syntax/word styles, slicing only the pieces on screen.
export function clipPieces(pieces, start, end) {
  const out = [];
  let at = 0;
  for (const piece of pieces) {
    const next = at + piece.text.length;
    if (at >= end) break;
    if (next > start) out.push({ ...piece, text: piece.text.slice(Math.max(start - at, 0), end - at) });
    at = next;
  }
  return out;
}
