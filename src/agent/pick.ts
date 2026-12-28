// Whose a click in the site is. While the review's frames are on the page a plain click is Twinfork's: inside a frame — or on its
// number — it opens that change, the innermost of nested ones; past them all it asks for every change of the page. With ⌘ held
// (Ctrl off a Mac) it is the site's, and the page hears a plain click: a link opens here, not in a new tab — on a page with no
// change to open too, where a plain click is the site's already. While the person uses the site (`Overlay.off`) every click, with
// any key, is the site's as it is. What is Twinfork's is taken before the page's code, the
// recorder and the mirror hear it.
import type { Point } from "../compare/anchor.js";
import { isMac } from "../text/site-use-words.js";
import { closestOf, eventElement, isSubmitButton } from "./dom.js";
import type { Overlay } from "./overlay.js";

const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick"] as const;

/** The key held for a click to go to the site: Ctrl + click is a Mac's context menu. */
const held = (e: MouseEvent): boolean =>
  !e.altKey && !e.shiftKey && (isMac(navigator.platform) ? e.metaKey : e.ctrlKey);

/** A click of the person's that is Twinfork's: on the change at node `i`, or of the number `n`; neither — past every frame. */
export interface Picked {
  i: number | null;
  n?: number;
  at: Point;
  /** On something of the site's own one presses. */
  control?: true;
}

export interface PickHost {
  pick(p: Picked): void;
  /** With every change framed: the number of the one a click here would open. */
  aim(n: number | null): void;
  /** The press ends what the portal shows at this moment, and does nothing else. */
  endsShow(): boolean;
}

const CONTROL =
  "a[href],button,input,select,textarea,label,summary,[contenteditable],[role=button],[role=link],[role=tab],[role=option]," +
  "[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=combobox]";

function isControl(el: Element | null): boolean {
  return !!el && (!!closestOf(el, CONTROL) || getComputedStyle(el).cursor === "pointer");
}

/** The press is on a scrollbar: the page is moved by it, nothing of it is pressed. */
function onScrollbar(e: MouseEvent, el: Element | null): boolean {
  if (!el) return false;
  const root = document.scrollingElement;
  if (root && (e.clientX >= root.clientWidth || e.clientY >= root.clientHeight)) return true;
  if (!(el instanceof HTMLElement) || !el.clientWidth) return false;
  const r = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  const scrolls = (v: string) => v === "auto" || v === "scroll";
  const [x, y] = [e.clientX - r.left - el.clientLeft, e.clientY - r.top - el.clientTop];
  return (
    (scrolls(s.overflowY) && x >= el.clientWidth && x < el.offsetWidth - el.clientLeft) ||
    (scrolls(s.overflowX) && y >= el.clientHeight && y < el.offsetHeight - el.clientTop)
  );
}

/** The page's code reads the event as of a click with no key held. */
function asPlain(e: MouseEvent) {
  for (const key of ["metaKey", "ctrlKey"]) Object.defineProperty(e, key, { value: false });
  const had = e.getModifierState.bind(e);
  Object.defineProperty(e, "getModifierState", {
    value: (key: string) => key !== "Meta" && key !== "Control" && had(key),
  });
}

/**
 * What the browser does by itself on a click with the key held — a link, a form sent, in a new tab — is stopped, and done as a plain
 * click does it once every listener of the page has heard the click, unless one of them says it is not to be done.
 */
function followHere(e: MouseEvent, el: Element | null) {
  const link = el && closestOf(el, "a[href],area[href]");
  const button = el && closestOf(el, "button,input");
  const sends = button && isSubmitButton(button) && !button.disabled ? button : null;
  const follow =
    link instanceof HTMLAnchorElement || link instanceof HTMLAreaElement
      ? // A copy out of the page: it goes where the link goes, and the page hears no second click.
        () => (link.cloneNode() as HTMLElement).click()
      : sends?.form
        ? () => sends.form?.requestSubmit(sends)
        : null;
  if (!follow) return;
  e.preventDefault();
  let stopped = false;
  const stop = () => {
    stopped = true;
  };
  Object.defineProperty(e, "preventDefault", { value: stop });
  Object.defineProperty(e, "defaultPrevented", { get: () => stopped });
  Object.defineProperty(e, "returnValue", {
    get: () => !stopped,
    set: (v: unknown) => v === false && stop(),
  });
  setTimeout(() => stopped || follow(), 0);
}

/** Registered before every other listener of the agent's. */
export function watchPicks(overlay: Overlay, host: PickHost) {
  type Taken = Pick<Picked, "i" | "n"> & {
    /** It opens nothing: it ended a show, or was let go elsewhere. */
    ends?: true;
  };
  // What the press began on: its click is that one's, or nobody's — the page must not hear the end of a press it had no start of.
  let taken: Taken | null = null;
  const at = (e: MouseEvent): Taken | null => {
    if (e.button !== 0) return null;
    const pin = overlay.pinAt(e.clientX, e.clientY);
    if (pin) return pin;
    const el = eventElement(e);
    if (!overlay.clicks || held(e) || onScrollbar(e, el)) return null;
    return { i: overlay.markedAt(el)?.i ?? null };
  };
  for (const type of PRESS)
    addEventListener(
      type,
      (ev) => {
        const e = ev as MouseEvent;
        if (!e.isTrusted) return;
        if (type === "pointerdown") {
          taken = at(e);
          // A press kept from the page does not give its frame the focus, and the portal hears a pick only from the frame with it.
          if (taken) window.focus();
          if (taken && host.endsShow()) taken.ends = true;
        }
        if (!taken) {
          if (!held(e) || overlay.off) return;
          asPlain(e);
          if (type === "click") followHere(e, eventElement(e));
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        // Let go on another one: the click then comes to what holds both, and is nobody's.
        if (type === "pointerup") {
          const now = at(e);
          if (now?.i !== taken.i || now.n !== taken.n) taken.ends = true;
        }
        // Kept for the `dblclick` that may follow: the next press sets it anew.
        if (type !== "click" || taken.ends || !overlay.drawn) return;
        const was = taken;
        const point = { x: e.clientX, y: e.clientY };
        // The number is Twinfork's own: what stands under it was not pressed.
        const control = was.n === undefined && isControl(eventElement(e));
        host.pick({
          i: was.i,
          ...(was.n === undefined ? {} : { n: was.n }),
          at: point,
          ...(control ? { control } : {}),
        });
      },
      { capture: true },
    );
  // What a click here would open: its number shows it can be pressed, and with every change framed its frame stands out.
  let aimed: number | null = null;
  const aim = (n: number | null) => {
    if (n === aimed) return;
    aimed = n;
    host.aim(n);
  };
  addEventListener(
    "pointermove",
    (e) => {
      if (!e.isTrusted) return;
      overlay.point(e.clientX, e.clientY, eventElement(e));
      aim(overlay.aimed);
    },
    { capture: true, passive: true },
  );
  document.documentElement.addEventListener("pointerleave", (e) => {
    if (!e.isTrusted) return;
    overlay.point(null);
    aim(null);
  });
}
