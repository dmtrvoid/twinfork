// The focus a page gives one of its elements while the browser's real focus is elsewhere — in the other version, or in
// the portal. Only one document in the window holds the real focus. A page's own `focus()` in a version the person is
// not in — an editor focusing its field on the repeated mousedown, a picker focusing its search box, a dialog its first
// button — took that focus away from the version the person types in (code editors, tom-select style pickers): their
// next keys landed in this version, and two pages that both take the focus back on blur pulled it to and fro.
// Here such a call holds the focus for the page instead: the element hears focus and focusin, and `document.activeElement`
// and `document.hasFocus()` say it is focused — what an editor asks before it draws its caret or takes keys — while the
// browser's real focus stays where the person is. A press of the person's here, or the real focus arriving, ends it.
// No library is named: it is the browser's own rule of «what has the focus», kept per version.

/** A press of the person's here gives this document the real focus: a `focus()` this long after it is theirs. */
const PRESS_MS = 1000;

/** The browser's own `hasFocus` and `activeElement`, taken before they are replaced (the module loads outside a page too). */
let nativeHasFocusOf: ((this: Document) => boolean) | null = null;
let nativeActive: ((this: Document) => Element | null) | null = null;

/** The element the page holds the focus on while the real focus is elsewhere; null — none, the browser's word stands. */
let held: Element | null = null;
/** When the person last pressed a key or the pointer here, and when this document last lost the real focus. */
let pressedAt = -Infinity;
let lostAt = -Infinity;
let performing: () => boolean = () => false;
let installed = false;

/** Whether this document has the browser's real focus — not what a page asking `hasFocus()` is told. */
export const nativeHasFocus = (): boolean =>
  (nativeHasFocusOf ?? Document.prototype.hasFocus).call(document);

/** The element the page is told has the focus while the real focus is elsewhere; null — none. */
export const heldFocus = (): Element | null => (held?.isConnected ? held : null);

/**
 * A `focus()` now is the page's own while the person is elsewhere: this document has no real focus, and the call is not
 * the answer to a press of the person's here (then the browser hands the real focus over in the same moment). A step
 * performed here is never the person's.
 */
export function standing(): boolean {
  if (nativeHasFocus()) return false;
  if (performing()) return true;
  return !(pressedAt > lostAt && performance.now() - pressedAt < PRESS_MS);
}

/**
 * Whether the browser would give this element the focus: natively focusable (a field, a button, a link — `tabIndex` 0),
 * given a `tabindex`, or an editable block; not disabled, and drawn.
 */
export function focusable(el: Element): boolean {
  if (!el.isConnected) return false;
  const h = el as HTMLElement;
  // Of an editable block only its host: what is inside it is edited there, not focused.
  const can = el.hasAttribute("tabindex") || h.tabIndex >= 0 || editableHost(el) === el;
  if (!can || el.matches(":disabled")) return false;
  return el.getClientRects().length > 0;
}

/** The editable block an element is in — its host, the outermost editable element; null — it is in none. */
export function editableHost(el: Element): HTMLElement | null {
  if (!(el instanceof HTMLElement && el.isContentEditable)) return null;
  let host: HTMLElement = el;
  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

/** The element and its ancestors up to the first one the browser would focus; null — none: a press there focuses nothing. */
export function focusableAt(el: Element): Element | null {
  for (let x: Element | null = el; x; x = x.parentElement ?? hostOf(x)) if (focusable(x)) return x;
  return null;
}

const hostOf = (el: Element): Element | null => {
  const root = el.parentNode;
  return root instanceof ShadowRoot ? root.host : null;
};

const focusInit = () => ({ composed: true, view: window });

/** The element the focus leaves hears it: blur, then focusout. */
function tellLeft(from: Element | null, to: Element | null) {
  from?.dispatchEvent(new FocusEvent("blur", { ...focusInit(), relatedTarget: to }));
  from?.dispatchEvent(
    new FocusEvent("focusout", { ...focusInit(), bubbles: true, relatedTarget: to }),
  );
}

/** The element the focus comes to hears it: focus, then focusin. */
function tellCame(to: Element | null, from: Element | null) {
  to?.dispatchEvent(new FocusEvent("focus", { ...focusInit(), relatedTarget: from }));
  to?.dispatchEvent(
    new FocusEvent("focusin", { ...focusInit(), bubbles: true, relatedTarget: from }),
  );
}

/** The focus goes from one element to another as far as the page hears it: blur and focusout, focus and focusin. */
export function tell(from: Element | null, to: Element | null) {
  tellLeft(from, to);
  tellCame(to, from);
}

/** A move of the held focus whose blur is being heard: what a focus() inside that blur does (`hold`). */
let moving: { done: boolean } | null = null;

/**
 * Hold the focus on `to` (null — on nothing) for the page, while the real focus is elsewhere. The page hears the move;
 * the same element again — nothing to hear. As the browser does it: a focus() the page makes while it hears the old
 * element's blur (a picker refocusing its control as it closes) takes the focus at once, and the move it interrupted
 * says nothing more — else the new element heard its focus only after the page had acted on the blur (TomSelect: the
 * list closed, then the late focus opened it again, over the editor below it).
 */
export function hold(to: Element | null) {
  const from = heldFocus();
  if (moving && !moving.done) {
    moving.done = true;
    held = to;
    tellCame(to, from);
    return;
  }
  if (to === from) return;
  held = to;
  const move = { done: false };
  moving = move;
  try {
    tellLeft(from, to);
    if (!move.done) {
      move.done = true;
      tellCame(to, from);
    }
  } finally {
    if (moving === move) moving = null;
  }
}

/** The focus for a step done here as a person would: the real one while this page has it, else held for the page. */
export function focusFor(el: Element) {
  if (!standing()) {
    (el as HTMLElement).focus?.({ preventScroll: true });
    return;
  }
  hold(el);
}

/** The element at this level of the tree that holds the focus: inside a web component, its host at the document's level. */
function heldAt(root: Document | ShadowRoot): Element | null {
  let n = heldFocus();
  while (n && n.getRootNode() !== root) {
    const r = n.getRootNode();
    n = r instanceof ShadowRoot ? r.host : null;
  }
  return n;
}

/**
 * What was held lets go: the browser's word of the focus stands again. The element hears its blur a moment later, unless
 * the real focus came to it meanwhile (a press on it, the window's focus returning there).
 */
function letGo() {
  const was = heldFocus();
  held = null;
  if (was)
    setTimeout(() => {
      if (nativeActive?.call(document) !== was) tell(was, null);
    }, 0);
}

/**
 * Install once per document. `busy` — a step is being performed here. From then on a page's `focus()` while the person
 * is elsewhere holds the focus instead of taking the browser's.
 */
export function installStandIn(busy: () => boolean) {
  performing = busy;
  if (installed) return;
  installed = true;
  const focus = (native: (this: Element, o?: FocusOptions) => void) =>
    function (this: Element, o?: FocusOptions) {
      if (!standing()) return native.call(this, o);
      // As the browser: a focus() on what cannot have the focus does nothing. Even the held element goes to `hold`: a
      // focus() inside its own move's blur is the browser's focus at once (`hold`, `moving`).
      if (focusable(this)) hold(this);
    };
  const blur = (native: (this: Element) => void) =>
    function (this: Element) {
      if (this === heldFocus()) hold(null);
      else native.call(this);
    };
  HTMLElement.prototype.focus = focus(HTMLElement.prototype.focus as never);
  SVGElement.prototype.focus = focus(SVGElement.prototype.focus as never);
  HTMLElement.prototype.blur = blur(HTMLElement.prototype.blur as never);
  SVGElement.prototype.blur = blur(SVGElement.prototype.blur as never);
  const hasFocusOf = Document.prototype.hasFocus;
  nativeHasFocusOf = hasFocusOf;
  Document.prototype.hasFocus = function (this: Document) {
    return hasFocusOf.call(this) || (this === document && heldFocus() !== null);
  };
  const activeOfDocument = Object.getOwnPropertyDescriptor(Document.prototype, "activeElement");
  const activeOfShadow = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "activeElement");
  if (activeOfDocument?.get) {
    const get = activeOfDocument.get;
    nativeActive = get;
    Object.defineProperty(Document.prototype, "activeElement", {
      ...activeOfDocument,
      get(this: Document) {
        return (this === document && heldAt(this)) || get.call(this);
      },
    });
  }
  if (activeOfShadow?.get) {
    const get = activeOfShadow.get;
    Object.defineProperty(ShadowRoot.prototype, "activeElement", {
      ...activeOfShadow,
      get(this: ShadowRoot) {
        return (this.ownerDocument === document && heldAt(this)) || get.call(this);
      },
    });
  }
  // The person's press here: the browser gives this document the real focus in the same moment. What was held lets go
  // first: the press's own handlers must see the focus as it really is — an editor that took the held focus for its own
  // (a page that focuses its editor on load) neither called focus() nor let the browser focus the frame, and the keys
  // went to the portal. The element hears its blur unless the real focus came to it.
  const pressed = (e: Event) => {
    if (!e.isTrusted) return;
    pressedAt = performance.now();
    if (!heldFocus() || nativeHasFocus()) return;
    letGo();
  };
  for (const type of ["pointerdown", "mousedown", "touchstart", "keydown"])
    addEventListener(type, pressed, { capture: true, passive: true });
  addEventListener("blur", (e) => {
    if (e.isTrusted && e.target === window) lostAt = performance.now();
  });
  // The real focus arrived: the browser's word stands again. What was held hears its blur, unless the real focus came
  // to that very element.
  addEventListener("focus", (e) => {
    if (e.isTrusted && e.target === window) letGo();
  });
}
