// Dates are compared. Two moments that almost coincide — a row made on the way of the
// review, a time drawn at the open — are one; the 2nd of October and the 23rd of August never are.
// The words of a snapshot keep a date as it is. What says a time of day («15:04», a moment with its time) or a span back
// («5 minutes ago») is a mark in them, by its kind and never by how near it is to now: what an element is named, matched,
// signed and fingerprinted by must not turn with the hour it was captured at. Beside the words stands what was said at the
// marks (`TimeSaid`), and the comparison reads that. A leaf: pure string functions, no DOM — the agent bundles it.
import {
  EPOCH_AHEAD_MS,
  EPOCH_PAST_MS,
  MOMENT_SLACK_MS,
  NOW_WINDOW_MS,
  RELATIVE_SLACK_MS,
} from "./rules.js";

/** What a masked time-like fragment becomes. */
export const TIME_MARK = "⟨t⟩";

const MONTHS =
  "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|янв|фев|февр|мар|апр|мая|май|июн|июл|авг|сен|сент|окт|ноя|нояб|дек|января|февраля|марта|апреля|июня|июля|августа|сентября|октября|ноября|декабря";

/** A numeric date's day and month are plausible: day 1–31, month 1–12. */
const dayMonth = (d: string, m: string) =>
  Number(d) >= 1 && Number(d) <= 31 && Number(m) >= 1 && Number(m) <= 12;
/** Either order: 1.10.2026 (day first) or 10/1/2026 (month first). */
const eitherOrder = (a: string, b: string) => dayMonth(a, b) || dayMonth(b, a);

/** What a fragment is: a date (exact), a moment (a date and a time), a clock of the day, a span back from now. */
type Kind = "date" | "moment" | "clock" | "ago" | "epoch";

/** An epoch number in ms (a clock reading: 2001–2033) lies near `now` for the data and the text alike. */
export const isEpochNear = (ms: number, now: number): boolean =>
  ms - now < EPOCH_AHEAD_MS && now - ms < EPOCH_PAST_MS;

/**
 * Time-like fragments, each with a check of its parts: only a plausible date or clock is one, so versions (2.4.12),
 * ratios (16:9) and numbers that merely look alike stay text. In this order: a moment before the date it begins with.
 */
const TIME_LIKE: Array<{ kind: Kind; re: RegExp; ok?: (g: string[]) => boolean }> = [
  // 2026-10-01, 2026-10-01T09:00:00.000Z, 2026-10-01 09:00
  {
    kind: "moment",
    re: /\b\d{4}-(\d{2})-(\d{2})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?/g,
    ok: ([m, d]) => dayMonth(d as string, m as string),
  },
  // 01.10.2026, 1.10.2026, 10/1/2026 — a four-digit year, the same separator twice
  {
    kind: "date",
    re: /(?<![\d./])(\d{1,2})([./])(\d{1,2})\2(\d{4})(?![./]?\d)/g,
    ok: ([a, , b]) => eitherOrder(a as string, b as string),
  },
  // 10/1/26 — a short year with slashes
  {
    kind: "date",
    re: /(?<![\d./])(\d{1,2})\/(\d{1,2})\/(\d{2})(?![./]?\d)/g,
    ok: ([a, b]) => eitherOrder(a as string, b as string),
  },
  // 01.10.26 — a short year with dots only when day and month are padded: 2.4.12 is a version
  {
    kind: "date",
    re: /(?<![\d./])(\d{2})\.(\d{2})\.(\d{2})(?![./]?\d)/g,
    ok: ([d, m]) => dayMonth(d as string, m as string),
  },
  // 1796101181844 — a clock reading in ms; a number of 13 digits that begins like one and is no part of a longer one
  { kind: "epoch", re: /(?<![\d.,-])1\d{12}(?![\d]|[.,]\d)/g },
  // 9:41, 09:41:07, 9:41 PM, 9:41 a.m.
  {
    kind: "clock",
    re: /\b(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s?([ap])\.?m\.?)?(?![\w:])/gi,
    ok: ([h, m, sec, ap]) =>
      Number(h) <= (ap ? 12 : 23) && Number(m) <= 59 && (sec === undefined || Number(sec) <= 59),
  },
  // 3 Oct, 3 окт 2026, Oct 3, Oct 3, 2026
  {
    kind: "date",
    re: new RegExp(`\\b(\\d{1,2})\\s+(?:${MONTHS})\\.?(?:\\s+\\d{4})?(?![\\p{L}])`, "giu"),
    ok: ([d]) => Number(d) >= 1 && Number(d) <= 31,
  },
  {
    kind: "date",
    re: new RegExp(`(?<![\\p{L}])(?:${MONTHS})\\.?\\s+(\\d{1,2})(?:,?\\s+\\d{4})?\\b`, "giu"),
    ok: ([d]) => Number(d) >= 1 && Number(d) <= 31,
  },
  // 5 minutes ago, 12s ago, 3 дня назад, 2 мин. назад
  {
    kind: "ago",
    re: /\b\d+\s*(?:s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|wk|weeks?|mo|months?|y|yrs?|years?)\s+ago\b/gi,
  },
  { kind: "ago", re: /\b(?:a|an|one)\s+(?:second|minute|hour|day|week|month|year)\s+ago\b/gi },
  { kind: "ago", re: /\b(?:just now|a few seconds ago|moments? ago)\b/gi },
  {
    kind: "ago",
    re: /\d+\s*(?:секунд\p{L}*|сек\.?|минут\p{L}*|мин\.?|час\p{L}*|ч\.?|дн\p{L}*|день|недел\p{L}*|месяц\p{L}*|лет|год\p{L}*)\s+назад/giu,
  },
  { kind: "ago", re: /(?<![\p{L}])(?:только что|сейчас)(?![\p{L}])/giu },
];

/** Cheap pre-check: every pattern needs a digit or one of these words. */
const MAYBE_TIME = /\d|now|ago|moment|назад|только|сейчас/i;

interface Fragment {
  kind: Kind;
  raw: string;
}

/**
 * A character of the last private plane stands for the fragment while the others are looked for: no pattern matches it,
 * and no icon font draws there (they live in U+E000–F8FF and in plane 15).
 */
const HOLE = 0x100000;
const MAX_FRAGMENTS = 0x1000;
const HOLES = /[\u{100000}-\u{100fff}]/gu;
const HOLED = /[\u{100000}-\u{100fff}]/u;

/** The text with a hole in place of every time-like fragment, and the fragments by hole. */
function holes(text: string): { skeleton: string; fragments: Fragment[] } {
  const fragments: Fragment[] = [];
  if (!text || !MAYBE_TIME.test(text) || HOLED.test(text)) return { skeleton: text, fragments };
  let s = text;
  for (const { kind, re, ok } of TIME_LIKE) {
    s = s.replace(re, (raw: string, ...rest: unknown[]) => {
      // The groups come before the offset (a number) in replace's arguments.
      const groups = rest.slice(
        0,
        rest.findIndex((x) => typeof x === "number"),
      ) as string[];
      if ((ok && !ok(groups)) || fragments.length >= MAX_FRAGMENTS) return raw;
      fragments.push({ kind, raw });
      return String.fromCodePoint(HOLE + fragments.length - 1);
    });
  }
  return { skeleton: s, fragments };
}

const fill = (skeleton: string, f: (hole: number) => string): string =>
  skeleton.replace(HOLES, (c) => f((c.codePointAt(0) as number) - HOLE));

/** Every time-like fragment masked, wherever it lies. */
export function maskTimes(text: string): string {
  const { skeleton, fragments } = holes(text);
  return fragments.length ? fill(skeleton, () => TIME_MARK) : text;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A clock as ms of the day; null — not one. */
function clockOf(raw: string): { ms: number; seconds: boolean } | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s?([ap])?/i.exec(raw);
  if (!m) return null;
  const pm = m[4]?.toLowerCase();
  const h = (Number(m[1]) % (pm ? 12 : 24)) + (pm === "p" ? 12 : 0);
  return {
    ms: h * HOUR + Number(m[2]) * MINUTE + Number(m[3] ?? 0) * SECOND,
    seconds: m[3] !== undefined,
  };
}

/** The unit of a relative word, ms; the Russian ones by their first letters. */
const UNITS: Array<[RegExp, number]> = [
  [/^(?:s|sec|сек)/i, SECOND],
  [/^(?:mo|мес)/i, 30 * DAY],
  [/^(?:m|мин)/i, MINUTE],
  [/^(?:h|ч)/i, HOUR],
  [/^(?:d|д)/i, DAY],
  [/^(?:w|нед)/i, 7 * DAY],
  [/^(?:y|лет|год)/i, 365 * DAY],
];

/** How far back a relative word says, ms. */
function agoOf(raw: string): number {
  const m = /^(\d+|an?|one)\s*([\p{L}]+)/iu.exec(raw);
  if (!m || /few|moment|now/i.test(raw)) return 0;
  const n = /^\d/.test(m[1] as string) ? Number(m[1]) : 1;
  return n * (UNITS.find(([re]) => re.test(m[2] as string))?.[1] ?? 0);
}

/** Whether a moment says its seconds, its minutes only, or just the day. */
const precision = (raw: string): "seconds" | "minutes" | "day" =>
  /\d:\d{2}:\d{2}/.test(raw) ? "seconds" : /\d:\d{2}/.test(raw) ? "minutes" : "day";

/** A fragment that says no time: it stays in the words, compared word for word. */
const isDate = (f: Fragment) =>
  f.kind === "date" || (f.kind === "moment" && precision(f.raw) === "day");

/** A unit written short: «min», «hrs», «ч.» — a page that writes it in full says it otherwise. */
const SHORT_UNIT = /^\d+\s*(?:s|secs?|m|mins?|h|hrs?|d|wk?|mo|yr?|yrs|сек|мин|ч|дн)\.?(?:\s|$)/iu;

/**
 * How a fragment is written, whatever it says: two formats are two things a person sees. «9:59» and «10:00» are one, «9:41»
 * and «09:41» are not; «5 minutes ago» and «an hour ago» are one, «5 min ago» is not; a zone is part of it.
 */
function formOf({ kind, raw }: Fragment): string {
  if (kind === "ago") return SHORT_UNIT.test(raw) ? "ago short" : "ago";
  if (kind === "clock") {
    const [, h = "", rest = ""] = /^(\d+)([\s\S]*)$/.exec(raw) ?? [];
    return `clock ${rest.replace(/\d/g, "0").replace(/[ap](?=\.?m)/i, "x")}${h.length === 2 && Number(h) < 10 ? " padded" : ""}`;
  }
  const zone = /(?:Z|[+-]\d{2}:?\d{2})$/.exec(raw)?.[0] ?? "";
  return `${raw
    .slice(0, raw.length - zone.length)
    .replace(/\.\d+/, ".0")
    .replace(/\d/g, "0")}${zone}`;
}

/** «9:41» has no way to say a bare hour of two digits: with it, «09:41» is a padded one, «10:41» is either. */
const sameForm = (a: Fragment, b: Fragment): boolean => {
  const [x, y] = [formOf(a), formOf(b)];
  if (x === y) return true;
  if (a.kind !== "clock" || b.kind !== "clock") return false;
  const twoDigits = (f: Fragment) => /^1\d|^2\d/.test(f.raw);
  return x.replace(" padded", "") === y.replace(" padded", "") && (twoDigits(a) || twoDigits(b));
};

const circle = (a: number, b: number) => {
  const d = Math.abs(a - b) % DAY;
  return Math.min(d, DAY - d);
};

/** How far apart two fragments of one kind say; null — a fragment that is no moment, or cannot be read. */
function gapOf(a: Fragment, b: Fragment): number | null {
  if (a.kind !== b.kind || isDate(a) || isDate(b)) return null;
  if (a.kind === "ago") return Math.abs(agoOf(a.raw) - agoOf(b.raw));
  if (a.kind === "clock") {
    const [x, y] = [clockOf(a.raw), clockOf(b.raw)];
    return x && y ? circle(x.ms, y.ms) : null;
  }
  if (a.kind === "epoch") return Math.abs(Number(a.raw) - Number(b.raw));
  const gap = Math.abs(Date.parse(a.raw) - Date.parse(b.raw));
  return Number.isFinite(gap) ? gap : null;
}

/** Two fragments say one moment. `near` — both within the hour of their capture, where a minute's rounding is nothing. */
function sameMoment(a: Fragment, b: Fragment, near: boolean): boolean {
  if (a.raw === b.raw) return true;
  const gap = gapOf(a, b);
  // Nothing apart and written otherwise is another format, not another moment.
  if (gap === null || gap === 0) return gap === 0 && !differs(a, b);
  if (!sameForm(a, b)) return false;
  if (a.kind === "ago") return gap <= RELATIVE_SLACK_MS;
  // Two readings of the clock made at the run (a start, a build stamp) are one whatever the gap between the versions' starts.
  if (a.kind === "epoch") return near || gap <= MOMENT_SLACK_MS;
  return gap <= (precision(a.raw) === "seconds" ? MOMENT_SLACK_MS : near ? MINUTE : 0);
}

/** Written otherwise though they say one moment: only the digits of a second's fraction may be. */
const differs = (a: Fragment, b: Fragment) =>
  a.kind !== "moment" || a.raw.replace(/\.\d+/, "") !== b.raw.replace(/\.\d+/, "");

/** Every place of a text's fragments, in order, and its words with a mark at each. */
function placed(h: ReturnType<typeof holes>): { blank: string; at: Fragment[] } {
  const at: Fragment[] = [];
  const blank = fill(h.skeleton, (k) => {
    at.push(h.fragments[k] as Fragment);
    return TIME_MARK;
  });
  return { blank, at };
}

/** The longest text two moments are looked for in: a longer value is compared as it is. */
const MAX_READ = 1000;

/**
 * Two texts are one but for moments that almost coincide: the same words, the same formats, every moment within the slack.
 */
export function sameMoments(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length > MAX_READ || b.length > MAX_READ) return false;
  // Cheap first: what differs has a digit or a word of time in it, and most differing texts have no fragment at all.
  const x = holes(a);
  if (!x.fragments.length) return false;
  const y = holes(b);
  if (x.fragments.length !== y.fragments.length) return false;
  const [p, q] = [placed(x), placed(y)];
  return p.blank === q.blank && p.at.every((f, i) => sameMoment(f, q.at[i] as Fragment, false));
}

/** One thing a page said at a mark of its words. */
export interface Said {
  raw: string;
  /**
   * Within the hour of the capture, by the clock of the page or of UTC: when the capture was taken, in ms since the epoch.
   * A page that only ticks sends no new capture (`sameTimes`), so the two versions' captures may be minutes apart.
   */
  near?: number;
}

/** What a page said at the marks of one text, in order: at those that are shown and, past the cut, at those of its tail. */
export interface TimeSaid {
  head: Said[];
  tail?: Said[];
}

/** Every mark of a text said, in order. */
export const allSaid = (t: TimeSaid | undefined): Said[] => [
  ...(t?.head ?? []),
  ...(t?.tail ?? []),
];

const kindOf = (raw: string): Fragment | null => {
  const h = holes(raw);
  return h.fragments.length === 1 ? (h.fragments[0] as Fragment) : null;
};

/** Whether a moment is within the hour of `now`, by the clock of the page or of UTC. */
function isNear(f: Fragment, now: number): boolean {
  if (f.kind === "ago") return true;
  if (f.kind === "epoch") return isEpochNear(Number(f.raw), now);
  if (f.kind === "moment") return Math.abs(Date.parse(f.raw) - now) < NOW_WINDOW_MS;
  const c = clockOf(f.raw);
  if (!c) return false;
  const d = new Date(now);
  const local = d.getHours() * HOUR + d.getMinutes() * MINUTE + d.getSeconds() * SECOND;
  return Math.min(circle(c.ms, local), circle(c.ms, now % DAY)) < NOW_WINDOW_MS;
}

/** The words of a text — a date as it is, a mark for every time of day — and what was said at the marks, in order. */
export function wordsAt(text: string, now: number): { text: string; said: Said[] } {
  const h = holes(text);
  if (!h.fragments.length) return { text, said: [] };
  const said: Said[] = [];
  const out = fill(h.skeleton, (k) => {
    const f = h.fragments[k] as Fragment;
    if (isDate(f)) return f.raw;
    said.push({ raw: f.raw, ...(isNear(f, now) ? { near: now } : {}) });
    return TIME_MARK;
  });
  return { text: out, said };
}

/** How many whole marks a text holds. */
export const marksIn = (text: string): number => text.split(TIME_MARK).length - 1;

/** Moved by about as much as the time went: `elapsed` ms between the two readings. */
function ticked(a: Fragment, b: Fragment, elapsed: number): boolean {
  const gap = gapOf(a, b);
  if (gap === null) return false;
  const slack = a.kind === "ago" || precision(a.raw) !== "seconds" ? MINUTE : 2 * SECOND;
  return Math.abs(gap - elapsed) <= slack;
}

/**
 * What two versions said at one mark: one moment, or a clock read as much later as its capture was taken later. A mark with
 * nothing beside it (a snapshot saved before) tells nothing.
 */
function sameSaid(a: Said | undefined, b: Said | undefined): boolean {
  if (!a || !b || a.raw === b.raw) return true;
  const [x, y] = [kindOf(a.raw), kindOf(b.raw)];
  if (!x || !y) return false;
  if (a.near === undefined || b.near === undefined) return sameMoment(x, y, false);
  return sameMoment(x, y, true) || (sameForm(x, y) && ticked(x, y, Math.abs(a.near - b.near)));
}

/**
 * What two texts say, as the list says it: null — the same words and at every mark one moment. Else the two texts with what
 * differs put in place of its mark. A mark that says one moment in both stays a mark: a clock beside an edit does not tick
 * into what the item says and an accept stands on.
 */
export function saidApart(
  before: string,
  after: string,
  was: readonly Said[] = [],
  is: readonly Said[] = [],
): { before: string; after: string } | null {
  const marks = marksIn(before);
  const apart =
    marks === marksIn(after)
      ? Array.from({ length: marks }, (_, i) => !sameSaid(was[i], is[i]))
      : [];
  if (before === after && !apart.some(Boolean)) return null;
  const say = (text: string, said: readonly Said[]) => {
    let k = -1;
    return text.replaceAll(TIME_MARK, () => {
      k++;
      return apart[k] ? (said[k]?.raw ?? TIME_MARK) : TIME_MARK;
    });
  };
  return { before: say(before, was), after: say(after, is) };
}

/** The text as the page shows it: what was said at every mark. */
export function sayTimes(text: string, said: readonly Said[] = []): string {
  let k = 0;
  return text.replaceAll(TIME_MARK, () => said[k++]?.raw ?? TIME_MARK);
}

/**
 * What a page said at the marks of one text at two moments `elapsed` ms apart is the same, or only ticked: every one as it
 * was, or moved by about as much as the time went (a clock, a countdown, «N minutes ago»). Else the page said another time.
 */
export function onlyTicked(was: readonly Said[], is: readonly Said[], elapsed: number): boolean {
  return (
    was.length === is.length &&
    was.every((w, i) => {
      const n = is[i] as Said;
      if (w.raw === n.raw) return true;
      const [x, y] = [kindOf(w.raw), kindOf(n.raw)];
      return !!x && !!y && ticked(x, y, elapsed);
    })
  );
}
