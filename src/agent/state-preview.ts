// The element as in another state (decisions 2026-12-14, 2026-12-15): a class change the branch made for a state that is
// not on screen — `enabled:bg-accent` on a disabled button, `hover:underline`, `md:flex` in a narrow frame — looks the same
// in both versions. The lens's switch asks each version to show its element as in a state: the declarations of the rules
// of the classes it has for it (`StateRequest.classes`, worked out by the portal from its snapshot) are put on the element
// itself, inline and important, whatever condition the rule had (a pseudo-class, a media query, the dark theme, a group's
// hover). A version without such classes shows nothing new — and so the change is seen to be the branch's. Only in the lens:
// the page is never repainted (the lens's head names the state). For a state of the pointer a pointer comes to the element
// first, so the person sees when it happens. Everything goes on `clear` (a blur, another item, «Now»): each property put on
// back to what the element had, the pointer gone. `style` is no attribute the snapshot reads; what the look moves is
// published as a hover's (`active`).
import type { StateRequest } from "../compare/protocol.js";
import { arrow } from "./cursor.js";
import { MAX_U } from "./overlay.js";
import { rectOf } from "./own-dom.js";
import { adoptStyles } from "./sheet.js";

const STYLE = `
.sp { position: fixed; left: 0; top: 0; pointer-events: none; transform-origin: 0 0; }
.sp svg { display: block; filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.35)); }
.sp path { fill: #fff; stroke: #111; }
`;
/** How long the pointer takes to come; the state is put on when it is there. */
export const COME_MS = 700;
/** Where it comes from: up and to the left of the element, in screen pixels. */
const FROM = { x: -90, y: -70 };
/** Rules nest in `@media`, `@layer`, `@supports` and in style rules this deep at most. */
const DEPTH = 6;

/** The selector names this class: `.cls` with the class written as CSS writes it (`.enabled\:bg-accent`), whole. */
function names(selector: string, cls: string): boolean {
  const token = `.${CSS.escape(cls)}`;
  for (let k = selector.indexOf(token); k >= 0; k = selector.indexOf(token, k + 1)) {
    const next = selector[k + token.length];
    if (next === undefined || !/[\w-]/.test(next)) return true;
  }
  return false;
}

/**
 * The declarations of a rule as it wrote them. Not by the longhands of `CSSStyleDeclaration`: a shorthand with a `var()`
 * (`border-color: var(--primary)`, Tailwind 4) gives each longhand an empty value there.
 */
function declared(cssText: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  const take = (end: number) => {
    const d = cssText.slice(from, end);
    const k = d.indexOf(":");
    if (k > 0)
      out.push([
        d.slice(0, k).trim(),
        d
          .slice(k + 1)
          .replace(/!\s*important\s*$/i, "")
          .trim(),
      ]);
    from = end + 1;
  };
  for (let k = 0; k < cssText.length; k++) {
    const c = cssText[k] as string;
    if (quote) {
      if (c === quote && cssText[k - 1] !== "\\") quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === ";" && depth === 0) take(k);
  }
  take(cssText.length);
  return out.filter(([p, v]) => p && v);
}

/** Declarations of every rule that names one of `classes`, or sits inside one that does, in the order of the sheets. */
export function declarationsOf(
  classes: readonly string[],
  sheets: Iterable<CSSStyleSheet>,
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const walk = (rules: CSSRuleList, inside: boolean, depth: number) => {
    for (const r of Array.from(rules)) {
      if (r instanceof CSSStyleRule) {
        const ours = inside || classes.some((c) => names(r.selectorText, c));
        if (ours) out.push(...declared(r.style.cssText));
        if (depth < DEPTH && r.cssRules?.length) walk(r.cssRules, ours, depth + 1);
      } else if (depth < DEPTH && r instanceof CSSGroupingRule) walk(r.cssRules, inside, depth + 1);
    }
  };
  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // another origin's sheet: its rules cannot be read
    }
    walk(rules, false, 0);
  }
  return out;
}

const sheetsOf = (): CSSStyleSheet[] => [
  ...Array.from(document.styleSheets),
  ...document.adoptedStyleSheets,
];

export class StatePreview {
  /**
   * What the element is shown as: the properties put on it and what its own style attribute had for each (value and
   * priority; "" — none), so `clear` gives back exactly that through the CSSOM — a strict CSP (`style-src` by nonce) does
   * not apply a style attribute written as a string.
   */
  private shown: {
    el: HTMLElement;
    was: Map<string, [string, string]>;
    timer: number;
    key: string;
  } | null = null;
  private pointer: HTMLDivElement;
  private u = 1;

  constructor(root: ShadowRoot) {
    adoptStyles(root, STYLE);
    this.pointer = document.createElement("div");
    this.pointer.className = "sp";
    this.pointer.append(arrow());
    this.pointer.style.display = "none";
    root.append(this.pointer);
  }

  /** The element is shown as in a state now: snapshots meanwhile are a hover's. */
  get active(): boolean {
    return this.shown !== null;
  }

  /** The portal draws this page at scale `k`: the pointer keeps its size on screen. */
  setZoom(k: number) {
    this.u = Number.isFinite(k) && k > 0 ? Math.min(MAX_U, 1 / k) : 1;
  }

  /**
   * `el` takes the look of `req.classes` in their state — a state of the pointer when the pointer has come to it. The same
   * request again (the lens measured anew) changes nothing.
   */
  show(el: Element, req: StateRequest) {
    const key = `${req.classes.join(" ")}|${req.pointer ? "p" : ""}|${(req.undo ?? []).join(" ")}`;
    if (this.shown?.el === el && this.shown.key === key) return;
    this.clear();
    if (!(el instanceof HTMLElement)) return;
    const was = new Map<string, [string, string]>();
    const set = (prop: string, value: string) => {
      if (!was.has(prop))
        was.set(prop, [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
      el.style.setProperty(prop, value, "important");
    };
    const put = () => {
      if (this.shown?.el !== el) return;
      const sheets = sheetsOf();
      const shown = declarationsOf(req.classes, sheets);
      // The opposite state's own look goes first (back to what the element has without it), then the state's.
      for (const [prop] of declarationsOf(req.undo ?? [], sheets))
        if (!shown.some(([p]) => p === prop)) set(prop, "revert");
      for (const [prop, value] of shown) set(prop, value);
    };
    if (!req.pointer) {
      this.shown = { el, was, timer: 0, key };
      put();
      return;
    }
    const r = rectOf(el);
    const at = {
      x: r.left + Math.min(r.width * 0.6, Math.max(0, r.width - 4)),
      y: r.top + Math.min(r.height * 0.6, Math.max(0, r.height - 4)),
    };
    const u = this.u;
    const from = { x: at.x + FROM.x * u, y: at.y + FROM.y * u };
    this.pointer.style.display = "block";
    this.pointer.style.scale = String(u);
    // `scale` goes before `transform`: the way is said in the pointer's own units.
    this.pointer.animate(
      [
        { transform: `translate(${from.x / u}px, ${from.y / u}px)` },
        { transform: `translate(${at.x / u}px, ${at.y / u}px)` },
      ],
      { duration: COME_MS, easing: "ease-out", fill: "forwards" },
    );
    this.shown = { el, was, timer: window.setTimeout(put, COME_MS), key };
  }

  /** As it was: the element's own style, no pointer. */
  clear() {
    const s = this.shown;
    this.shown = null;
    if (s) {
      window.clearTimeout(s.timer);
      for (const [prop, [value, priority]] of s.was)
        if (value) s.el.style.setProperty(prop, value, priority);
        else s.el.style.removeProperty(prop);
    }
    this.pointer.style.display = "none";
  }
}
