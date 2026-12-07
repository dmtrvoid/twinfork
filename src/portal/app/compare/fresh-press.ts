// A page cannot move the portal's focus, but it can move what is
// under the person's pointer — a frame's J moves the selection and the folded bar's «✓ Accept» turns to another item in
// place; a snapshot of the branch rebuilds the list; a frame's Z opens the lens with its own buttons over the page. The next
// click then decides what the person never aimed at. One guard for every control whose press decides: it takes no pointer
// for `FRESH_MS` after it appeared on the screen or changed what it decides — whatever the cause, so nothing has to be told
// apart or trusted. A key of the portal's own (Enter or Space on the focused control, A) is no pointer and goes through; so
// does the person's click a moment later. The control does not look different (only its hover waits as long).
//
// A control says what it decides in `data-decides` (`decides()`): an item's «✓ Accept» / «Undo accept» and «✎ Comment», a
// group's buttons, a file's «✓ Looked, accept», the lens's, «Merge into main…», «Discard branch…», «Send back to agent» and
// the sheets' own «Merge now», «Discard now», «Send back to agent». While fresh it carries `data-fresh` (`pointer-events:
// none`, index.css): a press there reaches its container, and the guard drops it before anything hears it. A pointer that
// waits until the control takes it — a person, or a test's `click()` (Playwright waits for the hit target) — decides.
// What is on the screen when the guard starts is not new to the person (the screen just drawn): only what comes later is.

/** How long a decision control takes no pointer after it appeared or changed what it decides. */
export const FRESH_MS = 500;

/** The attribute a decision control carries: what it decides — a new value is a new decision under the same place. */
const ATTR = "data-decides";
/** A decision control within its `FRESH_MS`. */
const FRESH = "data-fresh";

/** The props of a decision control: what it decides. */
export const decides = (what: string) => ({ [ATTR]: what });

/** When each control last appeared or changed what it decides (`performance.now()`). */
const since = new WeakMap<Element, number>();
/** The controls within their `FRESH_MS`. */
const fresh = new Set<Element>();

function mark(el: Element, at: number) {
  since.set(el, at);
  fresh.add(el);
  el.setAttribute(FRESH, "");
}

/** Mark the decision controls of an added node; true — there were some. */
function stamp(node: Node, at: number): boolean {
  if (!(node instanceof Element)) return false;
  const own = node.hasAttribute(ATTR);
  if (own) mark(node, at);
  const inside = node.querySelectorAll(`[${ATTR}]`);
  for (const el of inside) mark(el, at);
  return own || inside.length > 0;
}

/** The controls whose `FRESH_MS` is over take the pointer again. */
function sweep(now = performance.now()) {
  for (const el of fresh)
    if (now - (since.get(el) ?? 0) >= FRESH_MS) {
      fresh.delete(el);
      el.removeAttribute(FRESH);
    }
}

/** The fresh control a pointer's event at (x, y) falls on: under its target, or the target itself. */
function freshUnder(target: EventTarget | null, x: number, y: number, now: number) {
  if (!(target instanceof Element)) return null;
  const own = target.closest(`[${ATTR}]`);
  if (own && now - (since.get(own) ?? Number.NEGATIVE_INFINITY) < FRESH_MS) return own;
  for (const el of fresh) {
    if (now - (since.get(el) ?? 0) >= FRESH_MS || !target.contains(el)) continue;
    const r = el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return el;
  }
  return null;
}

/**
 * A pointer's press that came too soon after the control under it appeared or changed: true — drop it. A click by a key
 * (`detail` 0: Enter or Space on the focused control) is never one.
 */
function tooSoon(e: MouseEvent, now = performance.now()): boolean {
  if (e.type === "click" && e.detail === 0) return false;
  return freshUnder(e.target, e.clientX, e.clientY, now) !== null;
}

/** The pointer's events a press is made of: none of them reaches the portal while the control under it is fresh. */
const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;

/** Watch the portal's document for decision controls appearing or changing, and drop the presses that come too soon. */
export function watchFreshPresses(): () => void {
  const timers = new Set<number>();
  const later = () => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      sweep();
    }, FRESH_MS);
    timers.add(t);
  };
  const seen = new MutationObserver((records) => {
    const at = performance.now();
    let any = false;
    for (const r of records) {
      if (r.type === "attributes") {
        const el = r.target as Element;
        if (el.hasAttribute(ATTR)) {
          mark(el, at);
          any = true;
        }
      } else for (const n of r.addedNodes) if (stamp(n, at)) any = true;
    }
    if (any) later();
  });
  seen.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [ATTR],
  });
  // Before React's own listeners (they sit on the root): the press never reaches a handler.
  const onPress = (e: Event) => {
    if (!(e instanceof MouseEvent) || !tooSoon(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of PRESS) window.addEventListener(type, onPress, true);
  return () => {
    seen.disconnect();
    for (const type of PRESS) window.removeEventListener(type, onPress, true);
    for (const t of timers) window.clearTimeout(t);
    for (const el of fresh) el.removeAttribute(FRESH);
    fresh.clear();
  };
}
