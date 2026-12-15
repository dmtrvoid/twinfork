// Doing things in the app's page the way a person would, so frameworks see them: field values
// through the native setter plus input/change events (React's controlled inputs ignore a plain
// `el.value = …`), clicks as the full pointer/mouse sequence at a point inside the element, keys
// as keydown/keyup, scrolling by what actually scrolls the element (a container or the page).
import type { Point } from "../compare/anchor.js";
import type { EditKey, Modifiers, TypedKey } from "../compare/steps.js";
import { rootOf, submitForm } from "./own-dom.js";
import { editableHost, focusableAt, hold, standing, tell as tellFocusMove } from "./stand-in.js";

export type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export const isField = (el: Element): el is Field =>
  el instanceof HTMLInputElement ||
  el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement;

/** A checkbox or radio: its value is whether it is checked. */
export const isToggle = (el: Element): el is HTMLInputElement =>
  el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio");

/**
 * A checkbox or radio a person toggles through a label they can see: the input itself may be styled out of sight behind
 * it (a switch's slider), and the label is what they click.
 */
export const toggledByLabel = (el: Element): boolean =>
  isToggle(el) &&
  [...(el.labels ?? [])].some((l) => {
    const r = l.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });

/** What the field holds: "true"/"false" for a toggle, else its value. */
export function fieldValue(el: Field): string {
  return isToggle(el) ? String(el.checked) : el.value;
}

/** The options picked in a list of several picks (`select multiple`), else null: its `value` is only the first. */
export function pickedOf(el: Field): string[] | null {
  return el instanceof HTMLSelectElement && el.multiple
    ? [...el.selectedOptions].map((o) => o.value)
    : null;
}

/**
 * Set a field's value so the app's own handlers run. `picked` — the options of a list of several picks: each option is
 * picked or not by it (the value alone would leave only the first picked).
 */
export function setFieldValue(el: Field, value: string, picked?: string[]) {
  if (picked && el instanceof HTMLSelectElement && el.multiple) {
    for (const o of el.options) o.selected = picked.includes(o.value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (isToggle(el)) {
    // A click toggles it the way the app expects (React listens to click for checkboxes).
    if (el.checked !== (value === "true")) el.click();
    return;
  }
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * A list a person picks one value from has this value to pick. A list of several picks is not asked: what a person
 * picked there is not one value.
 */
export const hasOption = (el: HTMLSelectElement, value: string): boolean =>
  el.multiple ||
  // `:disabled` says it of an option of a disabled group too.
  [...el.options].some((o) => o.value === value && !o.matches(":disabled"));

/** The viewport point at a share of the element's box. */
export function pointIn(el: Element, at: Point | undefined): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width * (at?.x ?? 0.5), y: r.top + r.height * (at?.y ?? 0.5) };
}

/** Whatever inner node of the element is under this viewport point, else the element. */
export function nodeUnder(el: Element, { x, y }: { x: number; y: number }): Element {
  const hit = document.elementFromPoint(x, y);
  return hit && el.contains(hit) ? hit : el;
}

/**
 * The pointer goes from one element to another as the browser tells it — out of `from` and over `to`, with
 * the other one as `relatedTarget` (React tells enter and leave by it), leave and enter on each element crossed, one
 * move. Null — it came from outside the page, or leaves it.
 */
export function pointerMove(
  from: Element | null,
  to: Element | null,
  { x, y }: { x: number; y: number },
) {
  const o = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: x,
    clientY: y,
    view: window,
  };
  const own = { ...o, bubbles: false, cancelable: false };
  const p = { pointerId: 1, isPrimary: true, pointerType: "mouse" };
  const was = from ? flatChain(from) : [];
  const now = to ? flatChain(to) : [];
  const left = was.filter((el) => !now.includes(el));
  const entered = now.filter((el) => !was.includes(el)).reverse();
  const cross = (
    [out, leave, over, enter]: readonly [string, string, string, string],
    make: (type: string, init: MouseEventInit) => Event,
  ) => {
    from?.dispatchEvent(make(out, { ...o, relatedTarget: to }));
    for (const el of left) el.dispatchEvent(make(leave, { ...own, relatedTarget: to }));
    to?.dispatchEvent(make(over, { ...o, relatedTarget: from }));
    for (const el of entered) el.dispatchEvent(make(enter, { ...own, relatedTarget: from }));
  };
  const pointer = (type: string, init: MouseEventInit) => new PointerEvent(type, { ...init, ...p });
  const mouse = (type: string, init: MouseEventInit) => new MouseEvent(type, init);
  cross(["pointerout", "pointerleave", "pointerover", "pointerenter"], pointer);
  cross(["mouseout", "mouseleave", "mouseover", "mouseenter"], mouse);
  to?.dispatchEvent(pointer("pointermove", o));
  to?.dispatchEvent(mouse("mousemove", o));
}

/**
 * The focus goes from one element to another, as far as the page's handlers hear it. Not `focus()`: inside
 * an iframe it takes the browser's real focus from the version the person is in, and their field there blurs.
 */
export function focusMove(from: Element | null, to: Element | null) {
  // The events and their order are the stand-in's one rule of what the page hears of a focus move.
  tellFocusMove(from, to);
}

/**
 * pointerdown … click at a point of the element, on whatever inner node is under it. `count` — the click's number in a
 * quick series (`Step` click): the second of a double-click is followed by `dblclick`, as the browser's.
 */
export function clickAt(el: Element, at: Point | undefined, count = 1) {
  const { x, y } = pointIn(el, at);
  const target = nodeUnder(el, { x, y });
  const o = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: x,
    clientY: y,
    view: window,
    button: 0,
  };
  const p = { ...o, pointerId: 1, isPrimary: true, pointerType: "mouse" };
  // A click counts its number in the series, as the browser's does: an editor reads it from `detail` (0 — a third click
  // there: CodeMirror selected the whole line, and the next key replaced it).
  const m = { ...o, detail: count };
  target.dispatchEvent(new PointerEvent("pointerdown", p));
  const down = new MouseEvent("mousedown", { ...m, buttons: 1 });
  target.dispatchEvent(down);
  pressFocus(el, target, down.defaultPrevented);
  target.dispatchEvent(new PointerEvent("pointerup", p));
  target.dispatchEvent(new MouseEvent("mouseup", m));
  target.dispatchEvent(new MouseEvent("click", m));
  if (count === 2) target.dispatchEvent(new MouseEvent("dblclick", m));
}

/** How many moves a repeated drag makes between its press and its release, a frame apart. */
const DRAG_MOVES = 10;

/**
 * A drag the way the pointer makes one: the press at a point of `from`, moves over the page to a point of `to`, a frame
 * apart, each on whatever is under it (the page's handlers on the document hear them), and the release there. Pointer
 * and mouse events both: libraries listen to one or the other.
 */
export async function dragAlong(
  from: Element,
  at: Point | undefined,
  to: Element,
  toAt: Point | undefined,
) {
  const a = pointIn(from, at);
  const b = pointIn(to, toAt);
  const base = { bubbles: true, cancelable: true, composed: true, view: window, button: 0 };
  const under = ({ x, y }: { x: number; y: number }, fallback: Element) =>
    document.elementFromPoint(x, y) ?? fallback;
  const fire = (el: Element, kind: "down" | "move" | "up", { x, y }: { x: number; y: number }) => {
    const o = { ...base, clientX: x, clientY: y, buttons: kind === "up" ? 0 : 1 };
    const p = { ...o, pointerId: 1, isPrimary: true, pointerType: "mouse" };
    el.dispatchEvent(new PointerEvent(`pointer${kind}`, p));
    const m = new MouseEvent(`mouse${kind}`, kind === "move" ? o : { ...o, detail: 1 });
    el.dispatchEvent(m);
    return m;
  };
  const start = nodeUnder(from, a);
  const down = fire(start, "down", a);
  pressFocus(from, start, down.defaultPrevented);
  for (let k = 1; k <= DRAG_MOVES; k++) {
    const p = { x: a.x + ((b.x - a.x) * k) / DRAG_MOVES, y: a.y + ((b.y - a.y) * k) / DRAG_MOVES };
    fire(under(p, start), "move", p);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  }
  fire(under(b, to), "up", b);
}

/**
 * What a press does to the focus after its mousedown. While this page has the real focus — the element itself, when it
 * takes the keyboard (the page's own handlers focus anything else). While the real focus is elsewhere the browser's
 * default is done for the page, held (stand-in.ts): a mousedown it did not cancel focuses the nearest element that can
 * have the focus, or takes the focus off — an editor that cancels it focuses its own field in its handler.
 */
function pressFocus(el: Element, target: Element, cancelled: boolean) {
  if (!standing()) {
    if (el instanceof HTMLElement && el.tabIndex >= 0) el.focus({ preventScroll: true });
    return;
  }
  if (!cancelled) hold(focusableAt(target));
}

/** Legacy keyCode of the keys the engine carries over: old handlers still read it. */
const KEY_CODES: Record<string, number> = {
  Backspace: 8,
  Escape: 27,
  Tab: 9,
  Enter: 13,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Delete: 46,
};

/**
 * The element whose text the page draws itself, for an element keys went to; null — none, its value is what a person
 * sees. An editable block (its host); a field the page keeps out of sight — at most two pixels wide or high,
 * see-through, or of see-through text — and draws what is typed elsewhere: an editor's input field.
 */
export function drawnText(el: Element): Element | null {
  const host = editableHost(el);
  if (host) return host;
  if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) return null;
  if (el instanceof HTMLInputElement && !submitsOnEnter(el)) return null;
  // Asked of every key in a field (keydown, beforeinput, input): its box and style are read once a moment, not per key.
  const kept = hiddenField.get(el);
  const now = performance.now();
  if (kept && now - kept.at < HIDDEN_FIELD_MS) return kept.hidden ? el : null;
  const hidden = outOfSight(el);
  hiddenField.set(el, { hidden, at: now });
  return hidden ? el : null;
}

/** How long the verdict «the page keeps this field out of sight» holds for its next keys. */
const HIDDEN_FIELD_MS = 1000;
const hiddenField = new WeakMap<Element, { hidden: boolean; at: number }>();

/** A field at most two pixels wide or high, see-through, or of see-through text. */
function outOfSight(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width <= 2 || r.height <= 2) return true;
  const s = getComputedStyle(el);
  return Number(s.opacity) === 0 || /^rgba\(.*,\s*0\)$/.test(s.color) || s.color === "transparent";
}

/** The DOM `code` of a key typed as text or pressed: what keydown handlers that read the physical key see. */
function codeOf(key: string): string {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (key === " ") return "Space";
  return key.length > 1 ? key : "";
}

const keyInit = (
  key: string,
  shift: boolean,
  held: Modifiers = {},
): KeyboardEventInit & { keyCode: number; which: number } => {
  const keyCode =
    KEY_CODES[key] ?? (key.length === 1 ? (key.toUpperCase().codePointAt(0) ?? 0) : 0);
  return {
    key,
    code: codeOf(key),
    keyCode,
    which: keyCode,
    shiftKey: shift,
    ctrlKey: !!held.ctrl,
    metaKey: !!held.meta,
    altKey: !!held.alt,
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
  };
};

/**
 * Text arrives in the element as the browser puts a typed key there: beforeinput, which the page may cancel and do
 * itself; else the text at the caret — a field's selection, an editable block's (`execCommand` tells the page with its
 * own input) — and input.
 */
function insert(el: Element, text: string, inputType: string) {
  const o = { bubbles: true, cancelable: true, composed: true, inputType, data: text };
  if (!el.dispatchEvent(new InputEvent("beforeinput", o))) return;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    try {
      const start = el.selectionStart ?? el.value.length;
      el.setRangeText(text, start, el.selectionEnd ?? start, "end");
    } catch {
      // types without a selection (number, email): the text goes at the end
      el.value += text;
    }
    el.dispatchEvent(new InputEvent("input", { ...o, cancelable: false }));
    return;
  }
  caretInside(el);
  document.execCommand(
    inputType === "insertParagraph" ? "insertParagraph" : "insertText",
    false,
    text,
  );
}

/** The text before (after) the caret goes, as Backspace (Delete) takes it. */
function remove(el: Element, back: boolean) {
  const inputType = back ? "deleteContentBackward" : "deleteContentForward";
  const o = { bubbles: true, cancelable: true, composed: true, inputType };
  if (!el.dispatchEvent(new InputEvent("beforeinput", o))) return;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const [from, to] = start !== end ? [start, end] : back ? [start - 1, end] : [start, end + 1];
    if (from < 0 || to > el.value.length) return;
    el.setRangeText("", from, to, "end");
    el.dispatchEvent(new InputEvent("input", { ...o, cancelable: false }));
    return;
  }
  caretInside(el);
  document.execCommand(back ? "delete" : "forwardDelete");
}

/** The selection is in the editable block; else the caret goes to its end, where a person's first key would land. */
function caretInside(el: Element) {
  const sel = getSelection();
  if (!sel || (sel.anchorNode && el.contains(sel.anchorNode))) return;
  sel.selectAllChildren(el);
  sel.collapseToEnd();
}

/** Where an arrow, Home or End moves the caret: the direction and the unit of `Selection.modify`. */
const CARET_MOVES: Partial<Record<EditKey, ["backward" | "forward", string]>> = {
  ArrowLeft: ["backward", "character"],
  ArrowRight: ["forward", "character"],
  ArrowUp: ["backward", "line"],
  ArrowDown: ["forward", "line"],
  Home: ["backward", "lineboundary"],
  End: ["forward", "lineboundary"],
};

/** The caret moves as an arrow, Home or End moves it — with Shift, the selection grows. */
function moveCaret(el: Element, key: EditKey, shift: boolean) {
  const move = CARET_MOVES[key];
  if (!move) return;
  const [dir, by] = move;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    // A field is one line here: a character a step, the line's bounds its ends; up and down stay.
    const len = el.value.length;
    const pos = el.selectionEnd ?? len;
    const step = dir === "forward" ? 1 : -1;
    const to =
      by === "character"
        ? Math.min(len, Math.max(0, pos + step))
        : by === "lineboundary"
          ? dir === "forward"
            ? len
            : 0
          : pos;
    try {
      el.setSelectionRange(shift ? (el.selectionStart ?? to) : to, to);
    } catch {
      // no selection on this input type
    }
    return;
  }
  caretInside(el);
  getSelection()?.modify(shift ? "extend" : "move", dir, by);
}

/**
 * What the browser does with a chord in an editable element when the page left it to the browser: Ctrl/⌘+Z takes back,
 * with Shift (or Y) brings back, B / I / U style the text of an editable block, A selects all, X cuts. The editor that
 * handles the chord itself cancels its keydown, and none of this runs.
 */
function chordDefault(el: Element, chord: string, shift: boolean) {
  const c = chord.toLowerCase();
  const block = (el as HTMLElement).isContentEditable;
  if (block) caretInside(el);
  if (c === "z") document.execCommand(shift ? "redo" : "undo");
  else if (c === "y") document.execCommand("redo");
  else if (c === "a") {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
    else getSelection()?.selectAllChildren(el);
  } else if (c === "x") document.execCommand("delete");
  else if (block && CHORD_STYLES[c]) document.execCommand(CHORD_STYLES[c]);
}

const CHORD_STYLES: Record<string, string> = { b: "bold", i: "italic", u: "underline" };

/**
 * One key of a `keys` step, on the element that has the focus — as a person's key reaches it: keydown (keypress for
 * text), what the key does unless the page cancelled it, keyup. The page's handlers do the rest, as for a person.
 */
export function typeKey(el: Element, k: TypedKey) {
  if ("chord" in k) {
    const o = keyInit(k.chord, !!k.shift, k);
    if (el.dispatchEvent(new KeyboardEvent("keydown", o))) chordDefault(el, k.chord, !!k.shift);
    (focusedElement() ?? el).dispatchEvent(new KeyboardEvent("keyup", o));
    return;
  }
  if ("text" in k) {
    for (const ch of k.text) {
      const o = keyInit(ch, ch !== ch.toLowerCase());
      const go =
        el.dispatchEvent(new KeyboardEvent("keydown", o)) &&
        el.dispatchEvent(new KeyboardEvent("keypress", { ...o, charCode: ch.codePointAt(0) }));
      if (go) insert(el, ch, "insertText");
      el.dispatchEvent(new KeyboardEvent("keyup", o));
    }
    return;
  }
  const shift = !!k.shift;
  const o = keyInit(k.key, shift);
  if (el.dispatchEvent(new KeyboardEvent("keydown", o))) {
    switch (k.key) {
      case "Enter":
        if (!(el instanceof HTMLInputElement))
          insert(
            el,
            "\n",
            el instanceof HTMLTextAreaElement ? "insertLineBreak" : "insertParagraph",
          );
        break;
      case "Backspace":
      case "Delete":
        remove(el, k.key === "Backspace");
        break;
      case "Tab":
        moveFocus(el, shift);
        break;
      default:
        moveCaret(el, k.key, shift);
    }
  }
  (focusedElement() ?? el).dispatchEvent(new KeyboardEvent("keyup", o));
}

/**
 * An input where Enter is the implicit submission of its form, as Chromium does it: a field one types or slides in. Not a
 * toggle (its value is its own step) and not a button or a picker — there Enter is the element's own click.
 */
export const submitsOnEnter = (el: Element): el is HTMLInputElement =>
  el instanceof HTMLInputElement &&
  !isButtonInput(el) &&
  !["checkbox", "radio", "file", "color", "hidden"].includes(el.type);

/**
 * A text field that says it opens a list — a combobox, a field with a popup (`aria-haspopup`, `aria-expanded`): a click on
 * it opens the list, not the caret only, so the click is a step of its own as well as the value typed (a base-ui
 * combobox opened by a click no step recorded — in one version only, 20 items counted). A select keeps the browser's list.
 */
export const opensList = (el: Element): boolean =>
  (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
  (el.getAttribute("role") === "combobox" ||
    (el.hasAttribute("aria-haspopup") && el.getAttribute("aria-haspopup") !== "false") ||
    el.hasAttribute("aria-expanded"));

/** An input that is a button: a click on it is a step of its own, it holds no value a person sets. */
export const isButtonInput = (el: Element): boolean =>
  el instanceof HTMLInputElement && ["submit", "image", "reset", "button"].includes(el.type);

/** The input types whose field «blocks implicit submission» (HTML): two of them in a form without a submit button stop Enter. */
const BLOCKING = new Set([
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "date",
  "month",
  "week",
  "time",
  "datetime-local",
  "number",
]);

const isSubmitButton = (el: Element): el is HTMLButtonElement | HTMLInputElement =>
  (el instanceof HTMLButtonElement && el.type === "submit") ||
  (el instanceof HTMLInputElement && (el.type === "submit" || el.type === "image"));

/**
 * HTML's implicit submission of a form (Enter in one of its fields): its default button — the first submit button in tree
 * order whose form it is, inside it or joined by `form=` — is clicked, with its handlers, `formaction`, `formnovalidate`,
 * `name` and `value`; a disabled one means nothing happens. Without a submit button the form is submitted when it has
 * one field that blocks implicit submission, not more. `requestSubmit()` alone skips the click.
 */
export function submitImplicitly(form: HTMLFormElement) {
  const owned = ownedBy(form);
  const button = owned.find(isSubmitButton);
  if (button) {
    if (!button.matches(":disabled")) button.click();
    return;
  }
  const blocking = owned.filter((el) => el instanceof HTMLInputElement && BLOCKING.has(el.type));
  if (blocking.length <= 1) submitForm(form);
}

/** The buttons and inputs of a form, in tree order: `form.elements` leaves out image buttons, so the tree is walked. */
function ownedBy(form: HTMLFormElement): Array<HTMLButtonElement | HTMLInputElement> {
  const root = rootOf(form) as Document | ShadowRoot;
  return [...root.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button, input")].filter(
    (el) => el.form === form,
  );
}

/**
 * A submit button that can be pressed now, and the only one of its form — by the browser's own word of what its form
 * is, at the moment of the press (src/compare/submit-pair.ts says which button it is, by a snapshot).
 */
export const isOnlySubmit = (el: Element): boolean =>
  isSubmitButton(el) &&
  el.form !== null &&
  !el.matches(":disabled") &&
  ownedBy(el.form).filter(isSubmitButton).length === 1;

/**
 * Enter in a field the way the browser does it: keydown, keypress, what the key submits — unless the page cancelled the
 * key — and keyup, on what has the focus by then (a field left invalid takes it). `submit` — what the leading version's
 * browser did (a button's click, the form submitted, nothing); by default HTML's implicit submission of the field's form.
 */
export function pressEnter(
  el: HTMLInputElement,
  submit: () => void = () => el.form && submitImplicitly(el.form),
) {
  const o = keyInit("Enter", false);
  const focused = focusedElement();
  const done =
    el.dispatchEvent(new KeyboardEvent("keydown", o)) &&
    el.dispatchEvent(new KeyboardEvent("keypress", { ...o, charCode: 13 }));
  if (done) submit();
  const now = focusedElement();
  (now && now !== focused ? now : el).dispatchEvent(new KeyboardEvent("keyup", o));
}

/**
 * keydown and keyup of a key on an element, with the modifiers it was pressed with (a shortcut of the page); Tab also
 * moves the focus — when this page has it.
 */
export function pressKey(el: Element, key: string, shift: boolean, held: Modifiers = {}) {
  const o = keyInit(key, shift, held);
  const down = new KeyboardEvent("keydown", o);
  el.dispatchEvent(down);
  // A character without Ctrl or ⌘ is heard as keypress too, as the browser sends it: shortcut libraries listen there.
  if ([...key].length === 1 && !held.ctrl && !held.meta && !down.defaultPrevented)
    el.dispatchEvent(new KeyboardEvent("keypress", { ...o, charCode: key.codePointAt(0) }));
  // The focus moves — the real one while this page has it, else held for the page (stand-in.ts).
  if (key === "Tab" && !down.defaultPrevented) moveFocus(el, shift);
  // What the browser itself does with Escape: an untrusted key does not close a modal <dialog> or a popover.
  if (key === "Escape" && !down.defaultPrevented) dismissTopmost();
  el.dispatchEvent(new KeyboardEvent("keyup", o));
}

/**
 * The browser's own Escape (listmonk, 2026-12-13: the leader's native popover closed, the repeated one stayed open): the
 * topmost of an open modal <dialog> — it hears `cancel` first and may keep itself open — and an open popover. A page that
 * took Escape itself (`preventDefault` on keydown) keeps both, as in the browser.
 */
function dismissTopmost() {
  const modal = [...document.querySelectorAll("dialog")]
    .filter((d) => d.open && d.matches(":modal"))
    .at(-1);
  if (modal) {
    if (modal.dispatchEvent(new Event("cancel", { cancelable: true }))) modal.close();
    return;
  }
  const popover = [...document.querySelectorAll<HTMLElement>("[popover]")]
    .filter((p) => p.matches(":popover-open") && p.getAttribute("popover") !== "manual")
    .at(-1);
  popover?.hidePopover();
}

const TABBABLE = 'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]';

/** The next (previous) element in tab order, by page order — what Tab would focus. */
function moveFocus(from: Element, back: boolean) {
  const all = [...document.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (e) => e.tabIndex >= 0 && !(e as HTMLButtonElement).disabled && isVisible(e),
  );
  if (!all.length) return;
  const i = all.indexOf(from as HTMLElement);
  const at = i < 0 ? (back ? all.length - 1 : 0) : (i + (back ? -1 : 1) + all.length) % all.length;
  all[at]?.focus();
}

/**
 * The element's parent on the page: across the edge of an open shadow root to its host — the
 * snapshot walks open web components like the page, and so does everything that goes up
 * from one of their elements.
 */
export const parentOf = (el: Element): Element | null =>
  el.parentElement ?? (el.parentNode instanceof ShadowRoot ? el.parentNode.host : null);

/**
 * The element and its ancestors as CSS matches `:hover` on them — the flat tree: a slotted element
 * goes up through its slot, not to its light-DOM parent as `parentOf` does (the parent of a
 * snapshot node). Out of shadow roots to their hosts, both.
 */
export function flatChain(el: Element): Element[] {
  const out: Element[] = [];
  let node: Node | null = el;
  while (node) {
    if (node instanceof Element) out.push(node);
    const parent: Node | null =
      (node instanceof Element ? node.assignedSlot : null) ?? node.parentNode;
    node = parent instanceof ShadowRoot ? parent.host : parent;
  }
  return out;
}

/**
 * The element that has the focus: inside an open web component too, where `document.activeElement`
 * is the component's host.
 */
export function focusedElement(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/** Whether the element lives in a shadow root — events that are not composed never leave it. */
export const inShadow = (el: Element): boolean => el.getRootNode() instanceof ShadowRoot;

/** `closest`, across the edges of open shadow roots. */
export function closestOf(el: Element, selector: string): Element | null {
  for (let x: Element | null = el; x; x = parentOf(x)) if (x.matches(selector)) return x;
  return null;
}

/**
 * The element an event happened on: inside an open web component too, where the `target` a
 * listener on the page sees is retargeted to the component's host.
 */
export function eventElement(e: Event): Element | null {
  const first = e.composedPath()[0] ?? e.target;
  return first instanceof Element ? first : null;
}

/** The nearest ancestor that scrolls its own content, or null — the page scrolls it. */
export function scroller(el: Element): Element | null {
  for (let p = parentOf(el); p && p !== document.body; p = parentOf(p)) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** How far the element's top is below the top of what scrolls it (its container, else the viewport). */
export function offsetIn(el: Element, box: Element | null): number {
  const top = el.getBoundingClientRect().top;
  return box ? top - box.getBoundingClientRect().top - box.clientTop : top;
}

/** Scroll so the element's top is `offset` px below the top of what scrolls it. */
export function scrollToOffset(el: Element, offset: number) {
  const box = scroller(el);
  if (box) box.scrollTop += offsetIn(el, box) - offset;
  else jump(scrollYOf(el, offset));
}

export function isVisible(el: Element): boolean {
  return el instanceof HTMLElement
    ? el.offsetParent !== null || el.getClientRects().length > 0
    : el.getClientRects().length > 0;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** path + search of the page's address. */
export const here = () => location.pathname + location.search;

/** Scroll to `y` at once, without smooth scrolling. */
export const jump = (y: number) =>
  window.scrollTo({ top: Math.max(0, y), behavior: "instant" as ScrollBehavior });

/** The scroll position that puts the element's top `offset` px below the viewport's top. */
export const scrollYOf = (el: Element, offset: number) =>
  scrollY + el.getBoundingClientRect().top - offset;
