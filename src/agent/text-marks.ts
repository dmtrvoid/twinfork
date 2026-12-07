// Where the changed words of the lens's element are in this version: the
// session says what to look for (`TextMark`, compare/text-mark.ts), this finds it in the element's live text and measures
// it with a Range — a box per line it takes, or a caret's thin box — from the element's top left. Not found (the text is not
// the one the snapshot kept, a masked time) — nothing: the crop rings the element alone, as before.
import type { Rect } from "../compare/protocol.js";
import type { TextMark } from "../compare/text-mark.js";

/** The element's text with whitespace collapsed as the snapshot collapses it, and where each character of it lives. */
function flatText(el: Element): { text: string; at: { node: Text; i: number }[] } {
  const at: { node: Text; i: number }[] = [];
  let text = "";
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  // Whether a parent's text is drawn, asked once per parent (`checkVisibility` may recompute styles).
  const drawn = new Map<Element, boolean>();
  const shows = (p: Element): boolean => {
    let v = drawn.get(p);
    if (v === undefined) {
      v = !p.closest("script, style, template") && (p.checkVisibility?.() ?? true);
      drawn.set(p, v);
    }
    return v;
  };
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    const p = n.parentElement;
    if (p && !shows(p)) continue;
    const s = n.data;
    for (let i = 0; i < s.length; i++) {
      const ws = /\s/.test(s[i] ?? "");
      if (ws && (text === "" || text.endsWith(" "))) continue;
      text += ws ? " " : s[i];
      at.push({ node: n, i });
    }
  }
  return { text, at };
}

/** Where `find` starts in `text`: right after its context if that is there, else its first place; -1 — not there. */
function startOf(text: string, mark: TextMark): number {
  const whole = text.indexOf(mark.after + mark.find);
  if (whole >= 0) return whole + mark.after.length;
  if (!mark.find) return mark.after && text.endsWith(mark.after) ? text.length : -1;
  return text.indexOf(mark.find);
}

export function textRects(el: Element, mark: TextMark): Rect[] {
  const { text, at } = flatText(el);
  const s = startOf(text, mark);
  if (s < 0) return [];
  const box = el.getBoundingClientRect();
  const rel = (r: DOMRect): Rect => ({
    x: r.left - box.left,
    y: r.top - box.top,
    w: r.width,
    h: r.height,
  });
  const range = document.createRange();
  if (!mark.find) {
    // A caret: after the last character of the context (before the first, if there is no context).
    const prev = at[s - 1];
    const next = at[s];
    if (prev) range.setStart(prev.node, prev.i + 1);
    else if (next) range.setStart(next.node, next.i);
    else return [];
    range.collapse(true);
    const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
    return r.height > 0 ? [{ ...rel(r), w: 0 }] : [];
  }
  const first = at[s];
  const last = at[s + mark.find.length - 1];
  if (!first || !last) return [];
  range.setStart(first.node, first.i);
  range.setEnd(last.node, last.i + 1);
  // One box per line: the rects of one line (a text node per word, an inline element between) are joined.
  const lines: Rect[] = [];
  for (const r of range.getClientRects()) {
    if (r.width === 0 || r.height === 0) continue;
    const b = rel(r);
    const same = lines.find(
      (l) => Math.abs(l.y + l.h / 2 - (b.y + b.h / 2)) < Math.min(l.h, b.h) / 2,
    );
    if (!same) {
      lines.push(b);
      continue;
    }
    const x = Math.min(same.x, b.x);
    const y = Math.min(same.y, b.y);
    const right = Math.max(same.x + same.w, b.x + b.w);
    const bottom = Math.max(same.y + same.h, b.y + b.h);
    Object.assign(same, { x, y, w: right - x, h: bottom - y });
  }
  return lines;
}
