// Snapshot of the live page: every element with its identity, normalized text, attributes,
// state, visibility and geometry; wrappers kept for structure. Runs inside the app.
//
// What it cannot see it says: a page larger than the node limit is cut — visible elements and
// open dialogs first, then `main`, then the rest, so a footer goes before a modal — and the
// snapshot says how much (`truncated`), with the elements whose children were cut `partial`;
// frames (the element is in the snapshot, what is drawn in it is not), canvases, svg text and closed shadow roots
// are counted (`uncompared`). Open shadow roots are walked like the page.

import { fingerprint } from "../compare/compared.js";
import {
  type LoginState,
  type Rect,
  type SnapNode,
  type Snapshot,
  sigOf,
  type Times,
  type Truncated,
  type Uncompared,
} from "../compare/protocol.js";
import { AREA, LANDMARK_AREA } from "../text/areas.js";
import {
  ID_MARK,
  isGeneratedAttr,
  maskOrigin,
  normUrl,
  shownText,
  stableClasses,
  stableId,
  TAIL_KEEP,
} from "../text/normalize.js";
import { maskOwn, maskOwnUrl } from "../text/own.js";
import { DIALOG_ROLES } from "../text/rules.js";
import type { Side } from "../types.js";
import { brokenPage } from "./broken.js";
import { pageNow } from "./clock.js";
import { here, type Origin, originOf } from "./dom.js";
import { type Inherited, inMotion, isLaidOut, layoutOf, ownLook, svgColours } from "./look.js";
import { openersOf } from "./opener.js";
import { currentOwn } from "./own.js";
import {
  attr,
  attrNamesOf,
  checkVisibilityOf,
  classesOf,
  documentTitle,
  hasAttr,
  idOf,
  innerTextOf,
  kidsOf,
  nodesOf,
  rectOf,
  rootOf,
  shadowOf,
  tagOf,
  textOf,
} from "./own-dom.js";
import { secretField } from "./step-rules.js";
import { svgPrint } from "./svg-print.js";
import { wideLayout } from "./wide.js";

export const OVERLAY_ID = "__twinfork_overlay";

/**
 * Every text of the snapshot — words, attributes, a field's value, names and areas — as normalize.ts
 * has it, and with the version's own address masked first: base and branch live on different ports.
 */
const shown = (raw: string, max?: number, keep?: number) =>
  shownText(maskOwn(maskOrigin(raw, location.origin), currentOwn()), capturedAt, max, keep);
/** The words alone: an element's name, its area. */
const words = (raw: string, max?: number) => shown(raw, max).text;
/** The words of an attribute or a state, and what they said of now under `key` of `times`. */
function timed(raw: string, max: number, key: string, times: Times) {
  const { text, tail, said } = shown(raw, max);
  if (said) times[key] = said;
  return { text, tail };
}
/** The page's clock when the capture began: what «now» its words are read against. */
let capturedAt = pageNow();
/**
 * An own link: the origin goes (normUrl); the ports and folders of the version in its query too (a
 * `redirect_uri` that carries the page's own origin encoded).
 */
const normLink = (raw: string, origin: string) => maskOwnUrl(normUrl(raw, origin), currentOwn());

/** Where the capture's browser test hands it a version's environment (the agent does it from its config, agent.ts). */
export { setOwn } from "./own.js";

/**
 * Elements a snapshot takes at most. Measured: capturing 16 000 costs ~45 ms against
 * ~22 ms for 8 000, but the diff in the portal grows from ~130 to ~420 ms on every re-snapshot.
 */
const MAX_NODES = 8000;

/**
 * The elements the last snapshot took. A page that grows past `MAX_NODES` (a live log) must not push out what was
 * already seen: `plan` puts these right after what is in view, so the growing tail takes the room, not the button
 * an item was found on.
 */
let lastTaken: WeakSet<Element> = new WeakSet();

/**
 * Characters a snapshot keeps of the texts past their 200th (`SnapNode.tailText`), over all its elements: a page of
 * long texts grows by this much at most, not by `TAIL_KEEP` for each of 8 000 elements. The elements first in document
 * order keep their tails; later ones only the hash, and a change there is told without the piece around it.
 */
const TAIL_BUDGET = 200_000;

const SKIP = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "META",
  "LINK",
  "HEAD",
  "TITLE",
  "BASE",
]);
/** Their text is their name; inner spans and strongs are folded into them. */
const ATOMIC = new Set([
  "BUTTON",
  "A",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "LABEL",
  "SUMMARY",
  "OPTION",
  "LEGEND",
  "CAPTION",
  "TH",
]);
/** A picture or a frame: an element of the page whatever is drawn in it, named by its label. */
const MEDIA = new Set(["IMG", "SVG", "VIDEO", "CANVAS", "PICTURE", "AUDIO", "IFRAME"]);
const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "searchbox",
  "combobox",
  "listbox",
  "checkbox",
  "radio",
  "switch",
  "slider",
  "spinbutton",
  "tab",
  "menuitem",
  "option",
  "heading",
  "img",
]);
/** States of an element a person sees, besides its field's value, checked and open. */
const ARIA_STATES = [
  "aria-expanded",
  "aria-checked",
  "aria-selected",
  "aria-current",
  "aria-disabled",
  "aria-pressed",
];
/**
 * What `attrs` does not read (every attribute of an element but the noise). The noise:
 * `style`, `class` (compared on their own), `nonce`. Those with a field of their own, said once from there: `id`, `name`,
 * `role`, a testid, `aria-modal`, the aria states. The agent's one `data-` attribute sits on its script, which is skipped.
 */
const NOT_ATTRS = new Set([
  "style",
  "class",
  "nonce",
  "id",
  "name",
  "role",
  "data-testid",
  "data-test-id",
  "aria-modal",
  ...ARIA_STATES,
]);
/** Attributes that hold an address: base and branch hold their own origins and bundler hashes in them. */
const ADDRESS_ATTRS = new Set(["href", "src", "action", "formaction", "poster", "cite"]);
/** Attributes that hold addresses with their sizes: `a.png 1x, b.png 2x`. */
const ADDRESS_LISTS = new Set(["srcset", "imagesrcset"]);
/** Attributes that hold the ids of other elements: what `id` drops as generated they would still say. */
const ID_REFS = new Set([
  "for",
  "list",
  "form",
  "headers",
  "aria-controls",
  "aria-labelledby",
  "aria-describedby",
  "aria-owns",
  "aria-activedescendant",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "popovertarget",
  "commandfor",
]);
/** An attribute's words shown; past them a hash of the rest, as a text's `tail`. */
const ATTR_MAX = 120;
/** Inputs whose value is not what the person set or sees: captions, a file's fake path, toggles. */
const NO_VALUE = new Set([
  "submit",
  "button",
  "reset",
  "image",
  "hidden",
  "file",
  "checkbox",
  "radio",
]);

/** Hosts of closed shadow roots, as `watchShadowRoots` saw them attached. */
const closedHosts = new WeakSet<Element>();

/**
 * Closed shadow roots cannot be found from outside: count them as they are attached. Called once
 * when the agent starts (before the app's modules run); the page's own call goes through as is.
 */
export function watchShadowRoots(): void {
  const proto = Element.prototype as Element & { __tfShadow?: true };
  if (proto.__tfShadow) return;
  proto.__tfShadow = true;
  const attach = proto.attachShadow;
  proto.attachShadow = function (this: Element, init: ShadowRootInit): ShadowRoot {
    const root = attach.call(this, init);
    if (init.mode === "closed") closedHosts.add(this);
    return root;
  };
}

/** What the element is in now: the value a person sees (never a secret's), checked, open, aria. */
function stateOf(el: Element, T: string, times: Times): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const a of ARIA_STATES) {
    const v = attr(el, a);
    if (v !== null) out[a] = timed(v, 40, `state:${a}`, times).text;
  }
  if ((T === "DETAILS" || T === "DIALOG") && hasAttr(el, "open")) out.open = "true";
  if (T === "INPUT" || T === "TEXTAREA") {
    const f = el as HTMLInputElement | HTMLTextAreaElement;
    const type = T === "INPUT" ? (f as HTMLInputElement).type : "textarea";
    if (type === "checkbox" || type === "radio") {
      if ((f as HTMLInputElement).checked) out.checked = "true";
      // Only a script sets it, and no attribute follows.
      if ((f as HTMLInputElement).indeterminate) out.indeterminate = "true";
    } else if (
      !NO_VALUE.has(type) &&
      f.value &&
      !secretField({ type, name: f.name, autocomplete: f.getAttribute("autocomplete") ?? "" })
    ) {
      out.value = timed(f.value, 120, "state:value", times).text;
    }
  } else if (T === "SELECT") {
    const picked = [...(el as HTMLSelectElement).selectedOptions]
      .map((o) => (o.label || o.text).replace(/\s+/g, " ").trim().slice(0, 40))
      .join(", ");
    if (picked) out.selected = timed(picked, 400, "state:selected", times).text;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * The attribute `value`: a caption's or what a box or a hidden field sends — but in a field a person types in it is the
 * state, and only a state's rule (never a secret's) says whether to show it.
 */
function valueIsAttr(el: Element, T: string): boolean {
  if (T === "TEXTAREA") return false;
  if (T !== "INPUT") return true;
  const f = el as HTMLInputElement;
  return (
    NO_VALUE.has(f.type) &&
    !secretField({ type: f.type, name: f.name, autocomplete: f.getAttribute("autocomplete") ?? "" })
  );
}

/** A named attribute that `stateOf` reads as the element's state: said once, from there. */
function isState(name: string, el: Element, T: string): boolean {
  switch (name) {
    case "value":
      return !valueIsAttr(el, T);
    case "checked":
      return T === "INPUT";
    case "selected":
      return T === "OPTION";
    case "open":
      return T === "DETAILS" || T === "DIALOG";
    default:
      return false;
  }
}

/** An attribute's value as both versions should see it: an address, the ids of others, or words. */
function attrValue(name: string, raw: string, T: string, origin: string, times: Times): string {
  if (ADDRESS_ATTRS.has(name) || (name === "data" && T === "OBJECT")) return normLink(raw, origin);
  if (ADDRESS_LISTS.has(name))
    return raw
      .split(",")
      .map((one) => {
        const [link = "", ...size] = one.trim().split(/\s+/);
        return [normLink(link, origin), ...size].join(" ");
      })
      .join(", ");
  if (ID_REFS.has(name))
    return raw
      .trim()
      .split(/\s+/)
      .map((id) => stableId(id) ?? ID_MARK)
      .join(" ");
  const { text, tail } = timed(raw, ATTR_MAX, `attr:${name}`, times);
  return tail ? `${text} #${tail}` : text;
}

/** Every attribute of the element but what `NOT_ATTRS` names, in one order whatever order the page wrote them in. */
function attrsOf(
  el: Element,
  T: string,
  origin: string,
  times: Times,
  /** What an svg paints in (`svgColours`). */
  colours: () => string | undefined,
): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const name of attrNamesOf(el).sort()) {
    if (NOT_ATTRS.has(name) || isGeneratedAttr(name) || isState(name, el, T)) continue;
    // A frame's `srcdoc` is its content, and a frame's content is not compared (`uncompared.frames`): an embed writes a nonce
    // into it per version, so its hash made a pair of items on every page.
    if (name === "srcdoc" && (T === "IFRAME" || T === "FRAME")) continue;
    attrs[name] = attrValue(name, attr(el, name) ?? "", T, origin, times);
  }
  if (T === "SVG") {
    const painted = colours();
    if (painted) attrs.colours = painted;
  }
  // A button's value is its caption, whether the page wrote it or the browser's default.
  if (T === "INPUT" && ["submit", "button"].includes((el as HTMLInputElement).type)) {
    attrs.value = timed((el as HTMLInputElement).value, 80, "attr:value", times).text;
  }
  return attrs;
}

function implicitRole(el: Element): string | undefined {
  const explicit = attr(el, "role")?.split(/\s+/)[0];
  if (explicit) return explicit;
  const tag = tagOf(el).toUpperCase();
  switch (tag) {
    case "A":
      return hasAttr(el, "href") ? "link" : undefined;
    case "BUTTON":
      return "button";
    case "SELECT":
      return (el as HTMLSelectElement).multiple ? "listbox" : "combobox";
    case "TEXTAREA":
      return "textbox";
    case "IMG":
      return attr(el, "alt") === "" ? undefined : "img";
    case "UL":
    case "OL":
      return "list";
    case "LI":
      return "listitem";
    case "NAV":
      return "navigation";
    case "FORM":
      return "form";
    case "TABLE":
      return "table";
    case "TR":
      return "row";
    case "TD":
      return "cell";
    case "TH":
      return "columnheader";
    case "DIALOG":
      return "dialog";
    case "HEADER":
      return "banner";
    case "FOOTER":
      return "contentinfo";
    case "MAIN":
      return "main";
    case "ASIDE":
      return "complementary";
    case "INPUT": {
      const type = (el as HTMLInputElement).type;
      if (type === "checkbox" || type === "radio") return type;
      if (type === "range") return "slider";
      if (type === "number") return "spinbutton";
      if (type === "search") return "searchbox";
      if (["submit", "button", "reset", "image"].includes(type)) return "button";
      if (type === "hidden") return undefined;
      return "textbox";
    }
  }
  if (/^H[1-6]$/.test(tag)) return "heading";
  return undefined;
}

function ownText(el: Element): string {
  let s = "";
  for (const n of nodesOf(el)) if (n.nodeType === Node.TEXT_NODE) s += n.textContent ?? "";
  return s;
}

/** Fields whose content is what a person typed or chose, not the words of the label around them. */
const FIELD_CONTENT = new Set(["TEXTAREA", "SELECT", "OPTION", "DATALIST", "INPUT"]);

/**
 * The words of a `<label>` without the fields inside it. A field wrapped in its
 * label was named by the label's whole text — and a textarea's text is what was typed in it (React writes it there), so the
 * field was «ReviewLooks fine.» in the version typed in and could not be found in the other one. Nor the messages the
 * markup says are one (`aboutField`): an error shown inside the label made the field another one — unless nothing else is
 * left to name it by.
 */
function captionOf(label: Element, field: Element): string {
  const about = new Set(
    ["aria-describedby", "aria-errormessage"].flatMap((a) => attr(field, a)?.split(/\s+/) ?? []),
  );
  const wordsOf = (all: boolean) => {
    let out = "";
    const walk = (n: Node) => {
      for (const c of nodesOf(n)) {
        if (c.nodeType === Node.TEXT_NODE) out += textOf(c) ?? "";
        else if (
          c instanceof Element &&
          !FIELD_CONTENT.has(tagOf(c)) &&
          (all || !aboutField(c, about))
        )
          walk(c);
      }
    };
    walk(label);
    return out;
  };
  const name = wordsOf(false);
  return name.trim() ? name : wordsOf(true);
}

/** Roles of words that come and go to be read out, whatever they say. */
const MESSAGE_ROLES = new Set(["alert", "status"]);

/** A live message by the page's own markup: what comes there is read out. */
function isLive(el: Element): boolean {
  const live = attr(el, "aria-live");
  return MESSAGE_ROLES.has(attr(el, "role") ?? "") || live === "polite" || live === "assertive";
}

/**
 * Clipped to a point: how a page keeps words for a screen reader alone — every «visually hidden» class and the route
 * announcers of the frameworks are a box of 1×1 that shows nothing of what is in it.
 */
const unseen = (r: DOMRect, overflow: string) =>
  r.width <= 1 && r.height <= 1 && overflow !== "visible";

/** A message about a field, by the page's own markup: the field is described by it, or it is a live message. */
const aboutField = (el: Element, describes: ReadonlySet<string>): boolean =>
  describes.has(idOf(el)) || isLive(el);

function labelOf(el: Element): string | undefined {
  const aria = attr(el, "aria-label");
  if (aria) return words(aria, 80);
  const by = attr(el, "aria-labelledby");
  if (by) {
    // Inside a web component the label is in its own shadow root.
    const scope = rootOf(el) as Document | ShadowRoot;
    const t = by
      .split(/\s+/)
      .map((id) => (scope.getElementById?.(id) ?? document.getElementById(id))?.textContent ?? "")
      .join(" ");
    if (t.trim()) return words(t, 80);
  }
  if ("labels" in el) {
    const labels = (el as HTMLInputElement).labels;
    const t = labels ? [...labels].map((l) => captionOf(l, el)).join(" ") : "";
    if (t.trim()) return words(t, 80);
  }
  const alt = attr(el, "placeholder") ?? attr(el, "alt") ?? attr(el, "title");
  return alt ? words(alt, 80) : undefined;
}

/**
 * The words of an element as the code writes them, where the stylesheet draws them in another case (`text-transform`): `drawn` is
 * what the page shows, and an agent names an element by what its code says. Undefined — they are drawn as written.
 */
function writtenOf(el: Element, drawn: string): string | undefined {
  const line = (s: string) => s.replace(/\s+/g, " ").trim();
  const own = textOf(el) ?? "";
  const [a, b] = [line(own), line(drawn)];
  return a !== b && a.toLowerCase() === b.toLowerCase() ? words(own) : undefined;
}

/** A page area this element opens, or null: landmarks, labelled sections, keyed lists. */
function areaOf(el: Element, role: string | undefined): string | null {
  const aria = attr(el, "aria-label");
  const landmark = role ? LANDMARK_AREA[role] : undefined;
  if (landmark !== undefined) return aria ? words(aria, 30) : landmark;
  if (tagOf(el) === "SECTION" || tagOf(el) === "ARTICLE" || role === "region") {
    if (aria) return words(aria, 30);
    const h = el.querySelector(
      ":scope > h1, :scope > h2, :scope > h3, :scope > header h1, :scope > header h2",
    );
    if (h?.textContent?.trim()) return words(h.textContent, 30);
  }
  if ((role === "list" || role === "table") && (aria || attr(el, "data-testid"))) {
    return aria ? words(aria, 30) : humanize(attr(el, "data-testid") ?? "");
  }
  return null;
}

const humanize = (s: string) => {
  const t = s.replace(/[-_]+/g, " ").trim();
  return t ? t[0]?.toUpperCase() + t.slice(1) : AREA.list;
};

/** `moving` — it, or what it is in, is fading or growing now: as good as seen, whatever it has come to. */
function isVisible(el: Element, r: DOMRect, moving: boolean): boolean {
  if (r.width === 0 && r.height === 0 && tagOf(el) !== "INPUT" && !moving) return false;
  const checked = checkVisibilityOf(el, { opacityProperty: !moving, visibilityProperty: true });
  if (checked !== undefined) return checked;
  const cs = getComputedStyle(el);
  return cs.display !== "none" && cs.visibility !== "hidden" && (moving || cs.opacity !== "0");
}

/** Its coordinates ride the scroll of the page: `SnapNode.place` means nothing for it. */
function pinned(el: Element): boolean {
  const { position } = getComputedStyle(el);
  return position === "fixed" || position === "sticky";
}

const placeIn = (box: Origin, r: DOMRect) => ({
  x: Math.round(r.left - box.x),
  y: Math.round(r.top - box.y),
});

export interface Captured {
  snapshot: Snapshot;
  /** Elements by node index of this snapshot. */
  refs: Element[];
  /** Comparable fingerprint: equal → nothing changed for the diff. */
  hash: string;
  /** Open shadow roots walked into: their changes are the page's changes too. */
  roots: ShadowRoot[];
  /** The ends of what was on its way to another place, size or visibility (`SnapNode.moving`); [] — nothing was. */
  ends: Promise<unknown>[];
}

const skipped = (el: Element) => SKIP.has(tagOf(el).toUpperCase()) || idOf(el) === OVERLAY_ID;

/** SVG with words in it: one element; what is inside is compared as a whole (`svgPrint`), never told apart. */
const svgHasText = (el: Element) =>
  [...el.querySelectorAll("text, foreignObject")].some((t) => t.textContent?.trim());

/** `aria-modal="true"`: the page says this element is a modal dialog, whatever its role. */
const modal = (el: Element) => attr(el, "aria-modal") === "true";

/** An element that opens a dialog: what stays on screen over the page. */
function opensDialog(el: Element, T: string): boolean {
  if (T === "DIALOG") return true;
  return DIALOG_ROLES.has(attr(el, "role") ?? "") || modal(el);
}

/**
 * Which elements of a page larger than `limit` the snapshot takes: best first — visible ones and
 * open dialogs (tier 0), then out-of-view elements the last snapshot took (1), then out-of-view `main` (2), then the
 * rest (3), each tier in document order — so a cut takes the footer and the long tail of a list, not the modal at the
 * end of body, and not an element that was in the snapshot a moment ago. Null when everything fits. `of` — about how many elements the page has.
 */
function plan(limit: number): { keep: Set<Element>; of: number } | null {
  type Item = { el: Element; main: boolean; dialog: boolean };
  const tiers: Item[][] = [[], [], [], []];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const push = (el: Element, inMain: boolean, inDialog: boolean) => {
    if (skipped(el)) return;
    const T = tagOf(el).toUpperCase();
    const main = inMain || T === "MAIN" || attr(el, "role") === "main";
    const dialog = inDialog || opensDialog(el, T);
    const r = rectOf(el);
    // A box of no size (a portal's container, display: contents) holds what may be in view.
    const inView =
      r.width === 0 && r.height === 0
        ? checkVisibilityOf(el) !== false
        : r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    tiers[inView || dialog ? 0 : lastTaken.has(el) ? 1 : main ? 2 : 3]?.push({ el, main, dialog });
  };
  /** Children in reverse, so the stack gives them back in document order. */
  const pushKids = (it: Item) => {
    if (tagOf(it.el).toUpperCase() === "SVG") return;
    const light = kidsOf(it.el);
    for (let k = light.length - 1; k >= 0; k--) push(light[k] as Element, it.main, it.dialog);
    const shadow = shadowOf(it.el)?.children;
    if (shadow)
      for (let k = shadow.length - 1; k >= 0; k--) push(shadow[k] as Element, it.main, it.dialog);
  };
  const keep = new Set<Element>();
  push(document.documentElement, false, false);
  for (;;) {
    const stack = tiers.find((t) => t.length);
    if (!stack) return null;
    if (keep.size >= limit) break;
    const it = stack.pop() as Item;
    keep.add(it.el);
    pushKids(it);
  }
  let of = keep.size;
  for (const t of tiers) for (const it of t) of += 1 + it.el.getElementsByTagName("*").length;
  return { keep, of };
}

export function capture(side: Side, seq: number, status: number, login: LoginState): Captured {
  capturedAt = pageNow();
  const origin = location.origin;
  const sx = window.scrollX;
  const sy = window.scrollY;
  // A page within the limit is walked whole; a larger one by plan. Shadow roots are not in the
  // count: a walk that runs over after all is done again by plan.
  let keep: Set<Element> | null = null;
  let truncated: Truncated | undefined;
  const cut = () => {
    const p = plan(MAX_NODES);
    if (!p) return false;
    keep = p.keep;
    truncated = { nodes: p.keep.size, of: p.of };
    return true;
  };
  if (document.getElementsByTagName("*").length > MAX_NODES) cut();
  let taken = walkPage(keep, origin, sx, sy);
  if (taken.overflow && !keep && cut()) taken = walkPage(keep, origin, sx, sy);
  const { nodes, refs, roots, uncompared, drew, ends } = taken;
  lastTaken = new WeakSet(refs);
  // A hidden element's way: what opens the hidden thing it is in (opener.ts).
  for (const [i, k] of openersOf(refs, (n) => nodes[n]?.visible !== false)) {
    const node = nodes[i];
    if (node) node.opener = k;
  }

  const h1 = document.querySelector("h1")?.textContent ?? "";
  const notFound = /\b404\b|not found|не найден/i.test(`${documentTitle()} ${h1}`);
  const any = Object.values(uncompared).some((n) => n > 0);
  const broken = brokenPage(drew, uncompared);
  const snapshot: Snapshot = {
    side,
    seq,
    href: location.href,
    path: here(),
    status,
    title: documentTitle(),
    notFound,
    login,
    nodes,
    viewport: { w: innerWidth, h: innerHeight },
    ...(wideLayout() ? { wide: true as const } : {}),
    ...(truncated ? { truncated } : {}),
    ...(roots.length ? { shadowRoots: roots.length } : {}),
    ...(any ? { uncompared } : {}),
    ...(broken ? { broken } : {}),
  };
  // Fingerprint of what the diff compares (compared.ts).
  return { snapshot, refs, hash: fingerprint(snapshot), roots, ends };
}

/** One walk of the page in document order: everything, or only what `keep` holds. */
function walkPage(keep: Set<Element> | null, origin: string, sx: number, sy: number) {
  const nodes: SnapNode[] = [];
  const refs: Element[] = [];
  const roots: ShadowRoot[] = [];
  const uncompared: Uncompared = { closed: 0, frames: 0, canvases: 0, svgText: 0 };
  let overflow = false;
  // Some element on screen shows something — text, media, a control (`brokenPage`: else the page is blank).
  let drew = false;
  // What is left of the snapshot's room for the text kept past the 200th character (`TAIL_BUDGET`).
  let tailRoom = TAIL_BUDGET;
  const motion = inMotion();

  type Ctx = {
    inAtomic: boolean;
    area: string;
    shadow: boolean;
    /** What the element's `place` is measured from; null — the root has none. */
    box: Origin | null;
    /** What the parent passes on: its text colour and font; null — the root has no parent. */
    look: Inherited | null;
    /** What it is in is on its way (`SnapNode.moving`). */
    moving: boolean;
    /** What it is in changes its colour now (`Motion.ink`). */
    inked: boolean;
    /** It is in a box nobody sees (`unseen`); in a live region. */
    unseen: boolean;
    live: boolean;
    /** The blocks its parent lays out, each put here by itself (`layoutOf`), and whether one of them is on its way. */
    blocks: { at: Rect[]; moving: boolean };
  };
  /** Whether `el` went into the snapshot (false: skipped or cut). */
  const walk = (el: Element, parent: number, c: Ctx): boolean => {
    // SVG elements report lower-case tag names; HTML ones upper-case.
    const T = tagOf(el).toUpperCase();
    if (T === "IFRAME" || T === "FRAME") uncompared.frames++;
    if (SKIP.has(T) || idOf(el) === OVERLAY_ID) return true;
    if (keep ? !keep.has(el) : nodes.length >= MAX_NODES) {
      if (!keep) overflow = true;
      return false;
    }
    const tag = T.toLowerCase();
    const role = implicitRole(el);
    const atomic = ATOMIC.has(T);
    const r = rectOf(el);
    const rect: Rect = { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height };
    const boxed = r.width > 0 || r.height > 0;
    const style = getComputedStyle(el);
    const hidden = c.unseen || (boxed && unseen(r, style.overflow));
    const live = c.live || isLive(el);
    const announces = hidden && live;
    const place = c.box && boxed && !announces && !pinned(el) ? placeIn(c.box, r) : undefined;
    const testid = attr(el, "data-testid") ?? attr(el, "data-test-id") ?? undefined;
    // A name is an id of a field or a frame: one an embed generates (`apiproxy874e8e5…`) is no identity, as `id` (stableId).
    const name = stableId(attr(el, "name"));
    // A text keeps its tail whole or not at all: a half would read as a text that ends there.
    const times: Times = {};
    const drawn = atomic && !c.inAtomic ? innerTextOf(el) : null;
    const { text, tail, more, said } = shown(
      drawn ?? ownText(el),
      undefined,
      tailRoom >= TAIL_KEEP ? TAIL_KEEP : 0,
    );
    if (said) times.text = said;
    if (more) tailRoom -= more.length;
    const inked = c.inked || motion.ink.has(el);
    const attrs = attrsOf(el, T, origin, times, () => svgColours(el, inked, motion.ink));
    const state = stateOf(el, T, times);
    const media = MEDIA.has(T);
    const interactive = role !== undefined && INTERACTIVE_ROLES.has(role);
    const called =
      (role !== undefined && !interactive && !media ? labelOf(el) : undefined) ??
      (drawn === null ? undefined : writtenOf(el, drawn));
    const meaningful = c.inAtomic
      ? media || Boolean(testid) || interactive
      : Boolean(testid) || Boolean(name) || interactive || media || atomic || text !== "";
    const area = areaOf(el, role) ?? c.area;
    const classes = stableClasses(classesOf(el));
    if (T === "CANVAS") uncompared.canvases++;
    if (closedHosts.has(el)) uncompared.closed++;
    const moving = c.moving || motion.spot.has(el);
    const visible = isVisible(el, r, moving);
    if (visible && (text !== "" || media || interactive)) drew = true;
    // An svg says its colours by its shapes (`svgColours`); what is hidden paints nothing.
    const { look, passes } = ownLook(style, c.look, motion.look.has(el));
    if (visible && T !== "SVG" && !announces) Object.assign(attrs, look);
    if (visible && !announces && r.width > 0 && r.height > 0 && isLaidOut(style)) {
      c.blocks.at.push(rect);
      if (moving) c.blocks.moving = true;
    }
    const i = nodes.length;
    const node: SnapNode = {
      i,
      parent,
      tag,
      testid: testid || undefined,
      id: stableId(idOf(el)),
      name: name || undefined,
      role,
      label: interactive || media ? labelOf(el) : undefined,
      ...(called && called !== text ? { called } : {}),
      text,
      attrs,
      classes,
      visible,
      rect,
      ...(place ? { place } : {}),
      ...(moving ? { moving: true as const } : {}),
      meaningful,
      area,
      sig: sigOf(tag, classes),
      ...(state ? { state } : {}),
      ...(tail ? { tail } : {}),
      ...(more ? { tailText: more } : {}),
      ...(Object.keys(times).length ? { times } : {}),
      ...(c.shadow ? { shadow: true as const } : {}),
      ...(modal(el) ? { modal: true as const } : {}),
      ...(announces ? { announces: true as const } : {}),
    };
    nodes.push(node);
    refs.push(el);
    if (T === "SVG") {
      if (svgHasText(el)) {
        uncompared.svgText++;
        const print = svgPrint(el);
        if (print) node.drawing = print;
      }
      return true;
    }
    const inner: Ctx = {
      inAtomic: c.inAtomic || atomic,
      area,
      shadow: c.shadow,
      // A box of no size (display: contents) measures nothing: its children stand in the box above it.
      box: boxed ? originOf(el, r) : c.box,
      look: passes,
      inked,
      moving,
      unseen: hidden,
      live,
      blocks: { at: [], moving: false },
    };
    let whole = true;
    // What is rendered first: an open shadow root's elements, then the light ones (slotted).
    const sr = shadowOf(el);
    if (sr) {
      roots.push(sr);
      for (const k of sr.children) whole = walk(k, i, { ...inner, shadow: true }) && whole;
    }
    for (const k of kidsOf(el)) whole = walk(k, i, inner) && whole;
    if (!whole && keep) node.partial = true;
    if (whole && visible && !announces && !inner.blocks.moving)
      Object.assign(attrs, layoutOf(style, inner.blocks.at));
    return true;
  };
  walk(document.documentElement, -1, {
    inAtomic: false,
    area: AREA.page,
    shadow: false,
    box: null,
    look: null,
    moving: false,
    inked: false,
    unseen: false,
    live: false,
    blocks: { at: [], moving: false },
  });
  return { nodes, refs, roots, uncompared, overflow, drew, ends: motion.ends };
}
