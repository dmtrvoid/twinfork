// Values as both versions should be compared: generated ids and moments of «now» masked, keys
// sorted, long parts cut. The rules are those of the element diff — `normText` decides what looks like
// a date or a time, the path templating what looks like a generated id — with one
// difference: a date is masked only when it lies within an hour of the
// moment it was captured, i.e. it was made «now» (a new row's createdAt, Date.now() in props).
// Dates of the data itself (a seed's fixed dates) are values and are compared.
// Pure — the agent (props), the proxy (bodies, queries, answers) and the tests use it.
import { isGeneratedValue } from "../text/ids.js";
import { normText, ID_MARK as TEXT_ID_MARK, TIME_MARK } from "../text/normalize.js";
import { isOwnPort, maskOwn, OWN_MARK, type Own } from "../text/own.js";
import { MAX_KEPT, NOW_WINDOW_MS } from "../text/rules.js";
import type { CutRows, Json } from "./types.js";

/** What a masked moment of «now» becomes: the mark of the element diff (the portal shows it as time). */
export const NOW_MARK = TIME_MARK;
/** What a masked generated id becomes: the one mark of text/normalize.ts. */
export const ID_MARK = TEXT_ID_MARK;

const MAX_DEPTH = 8;
const MAX_ITEMS = 100;
const MAX_KEYS = 60;
const MAX_STRING = 200;
/** Nodes one value may have in all: a large answer is cut, not walked to the end. */
const MAX_NODES = 5000;
/** Cut marker of an array or an object: «…+12». */
export const MORE = "…+";
/** The one key of props too large to keep: their size instead (agent/react.ts). */
export const PROPS_CUT = "…";

const CUT_COUNT = /^…\+\d*$/;

/**
 * A value masking did not keep in full — a list or an object cut by its marker, a string cut to
 * MAX_STRING with «…», a value too deep, props kept as their size: what was left out is not known,
 * so two such values being equal proves nothing.
 */
export function isCut(value: Json): boolean {
  if (typeof value === "string") {
    return CUT_COUNT.test(value) || (value.length === MAX_STRING + 1 && value.endsWith("…"));
  }
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(isCut);
  return MORE in value || PROPS_CUT in value || Object.values(value).some(isCut);
}

/**
 * The longest list of a masked value cut by its marker (`[...100 items, "…+240"]`): rows compared
 * of rows sent. undefined — no list was cut (read in full, or cut elsewhere: a string, the keys).
 */
export function cutRows(value: Json): CutRows | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const list = Array.isArray(value) ? value : null;
  const inner = (list ?? Object.values(value)).map(cutRows);
  const last = list?.at(-1);
  const own =
    list && typeof last === "string" && CUT_COUNT.test(last)
      ? { kept: list.length - 1, of: list.length - 1 + Number(last.slice(MORE.length) || 0) }
      : undefined;
  return [own, ...inner].reduce<CutRows | undefined>(
    (best, r) => (r && (!best || r.of > best.of) ? r : best),
    undefined,
  );
}

/** An epoch number (ms or s) within the window around `now`. */
function isNowNumber(n: number, now: number): boolean {
  if (!Number.isFinite(n) || !Number.isInteger(n)) return false;
  if (n > 1e12 && n < 1e13) return Math.abs(n - now) < NOW_WINDOW_MS;
  if (n > 1e9 && n < 1e10) return Math.abs(n * 1000 - now) < NOW_WINDOW_MS;
  return false;
}

/** A string that is a date or a time (by the rules of the element diff) and lies around `now`. */
function isNowString(s: string, now: number): boolean {
  // The cheap tests first: most strings are not dates, and dates of the data are not «now».
  if (!/\d/.test(s)) return false;
  const t = Date.parse(s);
  if (!Number.isFinite(t) || Math.abs(t - now) >= NOW_WINDOW_MS) return false;
  return normText(s).includes(TIME_MARK);
}

/**
 * `own` — the version the value comes from: its ports and folders are one mark, as the page's text has
 * them, so the answer of base and the answer of branch on ports of their own are one value.
 */
function maskString(s: string, now: number, own?: Own): string {
  if (isGeneratedValue(s)) return ID_MARK;
  if (isNowString(s, now) || (/^\d{10}(?:\d{3})?$/.test(s) && isNowNumber(Number(s), now))) {
    return NOW_MARK;
  }
  const text = own ? maskOwn(s, own) : s;
  return text.length > MAX_STRING ? `${text.slice(0, MAX_STRING)}…` : text;
}

/** What a masking walks with: the nodes it may still visit, and the version the value is of. */
interface Budget {
  nodes: number;
  own?: Own;
}

/**
 * Any value → masked JSON: functions, symbols and elements (React's `$$typeof`) left out,
 * cycles and depth cut, keys sorted. `now` — when the value was captured (Date.now()); `own` — the version it is of.
 */
export function maskValue(value: unknown, now: number, own?: Own): Json {
  const budget: Budget = { nodes: MAX_NODES, ...(own ? { own } : {}) };
  return mask(value, now, 0, new Set<object>(), budget);
}

function mask(value: unknown, now: number, depth: number, seen: Set<object>, budget: Budget): Json {
  if (value === null || value === undefined) return null;
  switch (typeof value) {
    case "boolean":
      return value;
    case "number":
      if (!Number.isFinite(value)) return String(value);
      if (isNowNumber(value, now)) return NOW_MARK;
      return isOwnPort(value, budget.own) ? OWN_MARK : value;
    case "string":
      return maskString(value, now, budget.own);
    case "bigint":
      return value.toString();
    case "object":
      break;
    default:
      return null;
  }
  if (value instanceof Masked) return value.text;
  const obj = value as object;
  if (value instanceof Date) {
    const t = value.getTime();
    return Math.abs(t - now) < NOW_WINDOW_MS
      ? NOW_MARK
      : Number.isNaN(t)
        ? null
        : value.toISOString();
  }
  if (depth >= MAX_DEPTH || seen.has(obj) || --budget.nodes < 0) return MORE;
  const streamed = obj instanceof StreamObject ? obj : null;
  if (streamed ? streamed.element : "$$typeof" in obj) return null;
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      const out = value.slice(0, MAX_ITEMS).map((v) => mask(v, now, depth + 1, seen, budget));
      if (value.length > MAX_ITEMS) out.push(`${MORE}${value.length - MAX_ITEMS}`);
      return out;
    }
    if (value instanceof Map || value instanceof Set) {
      return mask([...value], now, depth, seen, budget);
    }
    const out: { [key: string]: Json } = {};
    const keys = (streamed ? [...streamed.entries.keys()] : Object.keys(obj)).sort();
    for (const k of keys.slice(0, MAX_KEYS)) {
      const v = streamed ? streamed.entries.get(k) : (obj as Record<string, unknown>)[k];
      if (typeof v === "function" || typeof v === "symbol") continue;
      out[k] = mask(v, now, depth + 1, seen, budget);
    }
    const count = streamed ? streamed.count : keys.length;
    if (count > MAX_KEYS) out[MORE] = count - MAX_KEYS;
    return out;
  } finally {
    seen.delete(obj);
  }
}

// --- a value read as a stream ------------------------------------------------------------------

/** A string masked as it was read: `mask` takes its text as is. */
class Masked {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

/** Where a value read as a stream was cut for the kept limit: `mask` gives the cut marker. */
const CUT = new Masked(MORE);

/** An object read as a stream: the entries `mask` can reach (the MAX_KEYS first keys), the rest counted. */
class StreamObject {
  readonly entries = new Map<string, unknown>();
  /** Its keys in all (a key repeated outside the kept ones counts again). */
  count = 0;
  /** It has a `$$typeof` key: `mask` gives it no value, as to any such object. */
  element = false;
  /** The largest kept key, once MAX_KEYS are kept: a larger key cannot be among the first. */
  max = "";
}

/**
 * A value masked when first asked for, then kept masked (the proxy masked
 * every JSON answer at once; most are never read). Masked as of `now` — when it was captured — as
 * maskValue would have masked it then.
 */
export class MaskedLater {
  private raw: unknown;
  private readonly now: number;
  private readonly own: Own | undefined;
  private masked: Json | undefined;

  constructor(raw: unknown, now: number, own?: Own) {
    this.raw = raw;
    this.now = now;
    this.own = own;
  }

  get(): Json {
    if (this.masked === undefined) {
      this.masked = mask(this.raw, this.now, 0, new Set<object>(), {
        nodes: MAX_NODES,
        ...(this.own ? { own: this.own } : {}),
      });
      this.raw = null;
    }
    return this.masked;
  }
}

/** A value as a trace holds it: masked already, or masked when first asked for. */
export const maskedNow = (v: Json | MaskedLater): Json => (v instanceof MaskedLater ? v.get() : v);

interface Frame {
  /** The container as kept, or null — read through only (beyond the limits, or not reached). */
  node: unknown[] | StreamObject | null;
  /** It is kept as the cut marker: too deep for `mask` to open, or over MAX_KEPT. */
  cut: boolean;
  /** Array: items so far. */
  items: number;
  /** Object: the key of the value being read, and whether that value is kept. */
  key: string;
  keep: boolean;
  /** Values kept under it, itself included. */
  size: number;
}

/**
 * maskValue of a JSON value read as a stream (src/proxy/json-reader.ts gives the events), without
 * the value whole: only what `mask` can reach is kept — arrays to MAX_ITEMS items (the rest counted),
 * objects to the MAX_KEYS first keys in sorted order, nothing below MAX_DEPTH, a string longer than
 * MAX_STRING masked as it comes — then masked as maskValue masks it, at once (`result`) or when first
 * asked for (`later`). The result is maskValue's whenever the kept part stays
 * within MAX_KEPT values; past it, what does not fit is the cut marker (a value over the limit says
 * so: `isCut`).
 */
export class MaskedStream {
  private readonly now: number;
  private readonly own: Own | undefined;
  private readonly frames: Frame[] = [];
  private root: unknown = null;
  private kept = 0;
  private readonly sizes = new WeakMap<object, number>([[CUT, 0]]);

  /** `now` — when the value was captured (Date.now()); `own` — the version it is of. */
  constructor(now: number, own?: Own) {
    this.now = now;
    this.own = own;
  }

  open(array: boolean): void {
    const keep = this.admit();
    const deep = this.frames.length >= MAX_DEPTH;
    const node = keep && !deep && this.kept < MAX_KEPT ? (array ? [] : new StreamObject()) : null;
    if (node) this.kept += 1;
    this.frames.push({ node, cut: keep && !node, items: 0, key: "", keep: false, size: 1 });
  }

  key(name: string): void {
    const f = this.frames.at(-1);
    const o = f?.node;
    if (!f || !(o instanceof StreamObject)) return;
    f.key = name;
    if (name === "$$typeof") o.element = true;
    const known = o.entries.has(name);
    if (!known) o.count += 1;
    f.keep = known || o.entries.size < MAX_KEYS || name < o.max;
  }

  value(v: string | number | boolean | null): void {
    if (!this.admit()) return;
    if (this.kept >= MAX_KEPT) {
      this.place(CUT);
      return;
    }
    this.kept += 1;
    // A string is masked with the rest when the value is asked for; a long one now, so that what is
    // kept stays as small as the masked value (MAX_STRING).
    this.place(
      typeof v === "string" && v.length > MAX_STRING
        ? new Masked(maskString(v, this.now, this.own))
        : v,
    );
  }

  close(): void {
    const f = this.frames.pop();
    if (!f) return;
    if (Array.isArray(f.node)) {
      // The items not kept are still counted: `mask` says how many more.
      if (f.items > f.node.length) f.node.length = f.items;
    }
    if (f.node) {
      this.sizes.set(f.node, f.size);
      this.place(f.node);
    } else if (f.cut) this.place(CUT);
  }

  /** The masked value, once it ended. */
  result(): Json {
    return this.later().get();
  }

  /** The value once it ended, masked when first asked for (MaskedLater). */
  later(): MaskedLater {
    return new MaskedLater(this.root, this.now, this.own);
  }

  /** Is the value starting now kept? (An array counts its item.) */
  private admit(): boolean {
    const f = this.frames.at(-1);
    if (!f) return true;
    if (!f.node) return false;
    if (Array.isArray(f.node)) return f.items++ < MAX_ITEMS;
    return f.keep;
  }

  private sizeOf(v: unknown): number {
    return typeof v === "object" && v !== null ? (this.sizes.get(v) ?? 1) : 1;
  }

  /** A finished kept value into its container (or as the root). */
  private place(v: unknown) {
    const f = this.frames.at(-1);
    if (!f) {
      this.root = v;
      return;
    }
    f.size += this.sizeOf(v);
    if (Array.isArray(f.node)) {
      f.node.push(v);
      return;
    }
    const o = f.node as StreamObject;
    if (o.entries.has(f.key)) this.drop(f, o, f.key); // a repeated key: the last one counts
    o.entries.set(f.key, v);
    if (o.entries.size > MAX_KEYS) {
      let max = f.key;
      for (const k of o.entries.keys()) if (k > max) max = k;
      this.drop(f, o, max);
    }
    if (o.entries.size === MAX_KEYS) {
      o.max = "";
      for (const k of o.entries.keys()) if (k > o.max) o.max = k;
    }
  }

  private drop(f: Frame, o: StreamObject, key: string) {
    const size = this.sizeOf(o.entries.get(key));
    f.size -= size;
    this.kept -= size;
    o.entries.delete(key);
  }
}

/** A query string → «a=0&a=1&b=2»: parameters in one order whatever the writing, values masked. */
export function canonicalQuery(search: string, now: number, own?: Own): string {
  const params = [...new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)];
  return params
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(maskString(v, now, own))}`)
    .sort()
    .join("&");
}

/** A request body → canonical masked JSON, or its raw text (cut) when it is not JSON; null — empty. */
export function canonicalBody(text: string, now: number, own?: Own): string | null {
  if (!text) return null;
  try {
    // maskValue sorts the keys: the JSON text is canonical.
    return JSON.stringify(maskValue(JSON.parse(text), now, own));
  } catch {
    return text.length > 2000 ? `${text.slice(0, 2000)}…` : text;
  }
}
