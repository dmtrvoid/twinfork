// Pure decisions of the step engine: where a link leads, which values a replay cannot repeat,
// which fields hold a secret, where in an element a click landed, and why a recorded step may
// fail to replay. No DOM, no globals — the page's address comes in as an argument.
import type { AnchorFit, Point } from "../compare/anchor.js";
import { STEP_KINDS, type Step } from "../compare/steps.js";

/** Elements that are the page itself, not one of its controls. */
const PAGE_TAGS = new Set(["HTML", "BODY"]);

/**
 * Whether a step the person made on an element (`tag`) is recorded without a target — the other
 * half of STEP_KINDS.untargeted, which the performer reads: a kind done on the focus when it has no
 * target ("focus": a key) goes without one when the page itself (html, body) has the focus, and is
 * done again on whatever has the focus then.
 */
export function recordedUntargeted(type: Step["type"], tag: string): boolean {
  return STEP_KINDS[type].untargeted === "focus" && PAGE_TAGS.has(tag.toUpperCase());
}

/**
 * path + search of `url` when it is another page of the app whose address is `current`; null for
 * another origin, a non-page URL, or the same path with a new #hash (that does not load a page).
 */
export function sameOriginPath(url: string, current: string): string | null {
  try {
    const here = new URL(current);
    const u = new URL(url, here);
    const path = u.pathname + u.search;
    return u.origin === here.origin && path !== here.pathname + here.search ? path : null;
  } catch {
    return null;
  }
}

/** Values a replay cannot repeat as is: ids, timestamps, numbered emails. */
export function uniqueLooking(v: string): boolean {
  return (
    /\b[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v) ||
    /\d{6,}/.test(v) ||
    /\d{4}-\d{2}-\d{2}T\d{2}:/.test(v) ||
    /\S+\d{3,}@\S+/.test(v)
  );
}

/** Where a click at (x, y) landed in a box, as shares of its size (3 decimals); undefined for an empty box. */
export function clickShare(
  x: number,
  y: number,
  box: { left: number; top: number; width: number; height: number },
): Point | undefined {
  if (!box.width || !box.height) return undefined;
  const share = (v: number) => Math.round(v * 1000) / 1000;
  return { x: share((x - box.left) / box.width), y: share((y - box.top) / box.height) };
}

/** Autocomplete tokens of a secret value: a password shown as text, a one-time code, a card. */
const SECRET_AUTOCOMPLETE = new Set([
  "current-password",
  "new-password",
  "one-time-code",
  "cc-number",
  "cc-csc",
]);
/** Words of a field's name that make its value a secret. */
const SECRET_WORDS = new Set([
  "password",
  "passwd",
  "otp",
  "card",
  "token",
  // A form's anti-forgery field: a secret, new on every load (`csrf`, Django's `csrfmiddlewaretoken` in one word).
  "csrf",
  "xsrf",
  "csrfmiddlewaretoken",
]);

/** «cardNumber», «otp_code» → ["card", "number"], ["otp", "code"]. */
const nameWords = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);

/**
 * A field whose value is never stored or replayed: a password field, and a text field that holds
 * one all the same — by its autocomplete (a shown password, a one-time code, a card) or its name.
 */
export function secretField(f: { type?: string; name?: string; autocomplete?: string }): boolean {
  if (f.type === "password") return true;
  const tokens = (f.autocomplete ?? "").toLowerCase().split(/\s+/);
  if (tokens.some((t) => SECRET_AUTOCOMPLETE.has(t))) return true;
  return nameWords(f.name ?? "").some((w) => SECRET_WORDS.has(w));
}

/** A field of the page that holds a secret (`secretField`); a list never does. */
export const secretOf = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): boolean =>
  !(el instanceof HTMLSelectElement) &&
  secretField({
    type: el.type,
    name: el.name,
    autocomplete: el.getAttribute("autocomplete") ?? "",
  });

/**
 * Why a recorded step may not replay, in words — and the one place they are written: the save sheet
 * tells the password apart by `UNSTABLE.password`, not by how its words begin.
 */
export const UNSTABLE = {
  elementByPosition: "element found by position",
  password: "the password is not saved",
  uniqueValue: "the value looks unique",
  fieldByPosition: "field found by position",
} as const;

/**
 * What the person's keys have put in a field, given what they had put before (`keys`), the field before this key and
 * right after it (before the page's own handler): a page that rewrites the text as it is typed (a mask, capitals) answers
 * the keys, not itself. A key at the end adds to them, a backspace at the end takes off; anything else (a paste, a key in the
 * middle, a field that held nothing) starts them from the field.
 */
export function keysAfter(
  keys: string | undefined,
  before: string,
  after: string,
  key: { inputType?: string; data?: string | null },
): string {
  if (keys === undefined || !before) return after;
  if (key.data && after === before + key.data) return keys + key.data;
  if (key.inputType === "deleteContentBackward" && after === before.slice(0, -1))
    return keys.slice(0, -1);
  return after;
}

/** Why a recorded click may not replay; null when its target is named by a stable key. */
export function unstableClick(fit: AnchorFit): string | null {
  return fit === "path" ? UNSTABLE.elementByPosition : null;
}

/** Why a recorded input may not replay; null when it will. */
export function unstableInput(secret: boolean, value: string, fit: AnchorFit): string | null {
  if (secret) return UNSTABLE.password;
  if (uniqueLooking(value)) return UNSTABLE.uniqueValue;
  return fit === "path" ? UNSTABLE.fieldByPosition : null;
}
