// Does the page lay itself out for a desktop's width? Its own styles say so: a rule for a window of at least a tablet's
// width (`@media (min-width: 768px)`, Tailwind's `md:`/`lg:` — `@media (width >= 48rem)`). An app whose manifest asks for
// a portrait screen but that has such rules is a site that also installs on a phone (Linkwarden), not a phone's app:
// the hint «This looks like a phone's app» stays away (src/portal/app/compare/MobileHint.tsx). Styles of another origin
// cannot be read and say nothing.

/** A window at least this wide (CSS px) is a tablet's or a desktop's. */
const WIDE_PX = 768;
const REM_PX = 16;
const MIN_WIDTH = /(?:min-width\s*:\s*|width\s*>=?\s*)([\d.]+)(px|rem|em)\b/g;
/** Rules nest in `@layer`, `@supports` and `@media` this deep at most before a sheet is given up on. */
const DEPTH = 4;

const known = new WeakMap<CSSStyleSheet, boolean>();

/** A media condition that asks for a window of at least `WIDE_PX`. */
export function wideCondition(text: string): boolean {
  for (const m of text.matchAll(MIN_WIDTH)) {
    const n = Number(m[1]) * (m[2] === "px" ? 1 : REM_PX);
    if (n >= WIDE_PX) return true;
  }
  return false;
}

function rulesWide(rules: CSSRuleList, depth: number): boolean {
  for (const r of Array.from(rules)) {
    if (r instanceof CSSMediaRule && wideCondition(r.conditionText || r.media.mediaText))
      return true;
    if (depth < DEPTH && r instanceof CSSGroupingRule && rulesWide(r.cssRules, depth + 1))
      return true;
  }
  return false;
}

function sheetWide(sheet: CSSStyleSheet): boolean {
  const k = known.get(sheet);
  if (k !== undefined) return k;
  let wide = false;
  try {
    wide = wideCondition(sheet.media.mediaText) || rulesWide(sheet.cssRules, 0);
  } catch {
    wide = false; // another origin's sheet
  }
  known.set(sheet, wide);
  return wide;
}

/** The page's styles lay it out for a tablet's or a desktop's width. */
export function wideLayout(): boolean {
  return Array.from(document.styleSheets).some(sheetWide);
}
