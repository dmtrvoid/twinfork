// A page written as markup — HTML, Vue, Svelte, the templates of a server — as a person reads it: its elements, their words and
// what each wears. Read by its tags, with no parser of any one language: what a template puts in is blank. A pure leaf; the
// same of JSX is read from its parse (edit-name.ts, edit-ties.ts).
import { escapeRe } from "../text/regex.js";
import { lineFinder } from "./scopes.js";

export const MARKUP_FILE =
  /\.(?:html?|vue|svelte|astro|ejs|hbs|handlebars|mustache|njk|liquid|twig|jinja2?|j2|erb|php|gohtml|tmpl|cshtml)$/;

/** Attributes a person reads or hears, the surest first. */
export const LABELS = ["aria-label", "title", "placeholder", "alt", "label"];

export type Section = "script" | "style" | "markup";

/** The text with only that section's lines left: every line stays where it is. */
export function only(text: string, section: Section): string {
  let now: Section = "markup";
  return text
    .split("\n")
    .map((line) => {
      const open = /^\s*<(script|style)\b[^>]*>\s*$/.exec(line)?.[1] as Section | undefined;
      const close = /^\s*<\/(?:script|style)>/.test(line);
      if (close) now = "markup";
      // The tags themselves are the markup's.
      const own = now;
      if (open) now = open;
      return own === section ? line : "";
    })
    .join("\n");
}

/** The words of a text a person reads; null — none worth saying. */
export function readable(text: unknown): string | null {
  const said = String(text ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&(?:apos|rsquo|#0?39);/g, "'")
    .replace(/&#?\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s·:,.—–-]+|[\s·:,—–-]+$/g, "");
  return (said.match(/\p{L}/gu)?.length ?? 0) >= 3 ? said : null;
}

/** The first words of an attribute a template may put something into. */
function labelled(value: string): string | null {
  for (const part of value.split(HOLES)) {
    const said = readable(part);
    if (said) return said;
  }
  return null;
}

interface Element {
  tag: string;
  start: number;
  /** Where its own tag ends: its attributes are before it. */
  open: number;
  end: number;
  attributes: Map<string, { value: string; at: number }>;
  up: Element | null;
}

/** Words of the screen and where they stand: from their first letter to their last. */
interface Said {
  words: string;
  start: number;
  end: number;
}

const ALONE = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|!doctype)$/;
/** Tags that end by themselves where the next one of these opens: `<li>One<li>Two`. */
const ENDED_BY: Record<string, RegExp> = {
  li: /^li$/,
  p: /^(?:p|div|ul|ol|dl|table|form|section|article|header|footer|main|nav|aside|h[1-6]|pre|hr|blockquote|fieldset)$/,
  dt: /^d[td]$/,
  dd: /^d[td]$/,
  option: /^opt(?:ion|group)$/,
  td: /^(?:t[dhr]|tbody|tfoot)$/,
  th: /^(?:t[dhr]|tbody|tfoot)$/,
  tr: /^(?:tr|tbody|tfoot)$/,
};
/** What keeps a tag above it open, whatever opens inside: a list in an item of a list. */
const HOLDS = /^(?:ul|ol|dl|table|select|template|svg)$/;

/** Stands for a character of what a template puts in: the words on its two sides are two texts. */
const HOLE = "\u0000";
const HOLES = new RegExp(`${HOLE}+`);
const BETWEEN_CLASSES = new RegExp(`[\\s${HOLE}]+`);

const filled = (text: string, by: string) => text.replace(/[^\n]/g, by);

/** Everything from `open` to the `close` after it as `by`; one never closed is left — `toEnd`: goes on to the end. */
function blanked(text: string, open: string, close: string, by: string, toEnd = false): string {
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const from = text.indexOf(open, at);
    if (from < 0) break;
    const to = text.indexOf(close, from + open.length);
    if (to < 0 && !toEnd) break;
    const end = to < 0 ? text.length : to + close.length;
    out.push(text.slice(at, from), filled(text.slice(from, end), by));
    at = end;
  }
  return out.length ? out.join("") + text.slice(at) : text;
}

/** A page with its comments and code as spaces: every offset stays. */
function codeless(text: string): string {
  // What Astro runs before the page.
  const front = /^---\r?\n/.test(text) ? text.indexOf("\n---", 3) : -1;
  const page = front < 0 ? text : filled(text.slice(0, front + 4), " ") + text.slice(front + 4);
  const read = blanked(page, "<!--", "-->", " ");
  const low = read.toLowerCase();
  const out: string[] = [];
  let at = 0;
  for (const m of low.matchAll(/<(script|style)\b[^<>]*>/g)) {
    const from = m.index + m[0].length;
    if (from < at) continue;
    const to = low.indexOf(`</${m[1]}`, from);
    if (to < 0) break;
    out.push(read.slice(at, from), filled(read.slice(from, to), " "));
    at = to;
  }
  return out.join("") + read.slice(at);
}

/** Only what a person reads: what a template puts in is holes. Every offset stays. */
function inked(page: string): string {
  let out = blanked(page, "<%", "%>", HOLE);
  out = blanked(out, "<?", "?>", HOLE, true);
  for (const [open, close] of [
    ["{{", "}}"],
    ["{%", "%}"],
    ["{#", "#}"],
  ] as const)
    out = blanked(out, open, close, HOLE);
  return braces(out);
}

/** `{value}` of Svelte and Astro, however deep its braces go; one with markup in it is read on. */
function braces(text: string): string {
  const closed = new Map<number, number>();
  const open: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") open.push(i);
    else if (text[i] === "}") {
      const from = open.pop();
      if (from !== undefined) closed.set(from, i);
    }
  }
  if (!closed.size) return text;
  const tags = [...text.matchAll(/<\/?[a-z]/gi)].map((m) => m.index);
  const out: string[] = [];
  let at = 0;
  for (const from of [...closed.keys()].sort((a, b) => a - b)) {
    if (from < at) continue;
    const to = closed.get(from) as number;
    const tag = tags[after(tags, from, (n) => n)];
    out.push(text.slice(at, from));
    if (tag !== undefined && tag < to) {
      out.push(" ");
      at = from + 1;
    } else {
      out.push(filled(text.slice(from, to + 1), HOLE));
      at = to + 1;
    }
  }
  return out.join("") + text.slice(at);
}

/** Index of the first of these, in their order, that stands at `offset` or after it. */
function after<T>(sorted: readonly T[], offset: number, of: (x: T) => number): number {
  let [lo, hi] = [0, sorted.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (of(sorted[mid] as T) < offset) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** A tag longer than this is no tag: a `<` in a text with a quote after it. */
const LONGEST = 20_000;

/** Where a tag that opens at `from` ends, its quoted values aside; null — it does not. */
function tagEnd(text: string, from: number): number | null {
  let quote = "";
  const last = Math.min(text.length, from + LONGEST);
  for (let i = from; i < last; i++) {
    const c = text[i] as string;
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
    else if (c === "<") return null;
  }
  return null;
}

const ATTRIBUTE = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/** The steps of an address a person or a template writes: `/notes/<%= id %>/archive` — notes, archive. */
const stepsOf = (address: string): string[] =>
  (address.split(/[?#]/)[0] ?? "").split("/").filter((s) => s && !HOLES.test(s));

export class Markup {
  private readonly root: Element;
  /** Its elements, its texts, those of headings and its labels, each in the order of the page. */
  private readonly all: Element[] = [];
  private readonly texts: Said[] = [];
  private readonly heads: Array<Said & { level: number }> = [];
  private readonly labels: Said[] = [];
  private readonly lineOf: (offset: number) => number;
  private readonly page: string;

  constructor(text: string) {
    this.page = codeless(text);
    this.lineOf = lineFinder(text);
    const read = inked(this.page);
    const end = text.length;
    const root: Element = { tag: "", start: 0, open: 0, end, attributes: new Map(), up: null };
    this.root = root;
    let at: Element = root;
    /** How many of each tag are open now. */
    const opened = new Map<string, number>();
    const count = (tag: string, by: number) =>
      opened.set(tag.toLowerCase(), (opened.get(tag.toLowerCase()) ?? 0) + by);
    const closeTo = (to: Element, offset: number) => {
      for (; at !== to; at = at.up as Element) {
        at.end = offset;
        count(at.tag, -1);
      }
    };
    let from = 0;
    for (const m of read.matchAll(/<(\/?)([A-Za-z!][\w.:-]*)/g)) {
      if (m.index < from) continue;
      const first = m.index + m[0].length;
      const to = tagEnd(read, first);
      if (to === null) continue;
      this.read(read, from, m.index, at);
      from = to + 1;
      const tag = m[2] as string;
      const name = tag.toLowerCase();
      if (m[1]) {
        // A tag nobody opened closes nothing; one closed over others closes them.
        if (!opened.get(name)) continue;
        let own: Element | null = at;
        while (own && own.tag.toLowerCase() !== name) own = own.up;
        if (!own?.up) continue;
        closeTo(own, m.index);
        own.end = from;
        at = own.up;
        count(own.tag, -1);
        continue;
      }
      let near = 20;
      for (let e: Element | null = at; e?.up && !HOLDS.test(e.tag.toLowerCase()); e = e.up)
        if (--near < 0) break;
        else if (ENDED_BY[e.tag.toLowerCase()]?.test(name)) {
          closeTo(e.up, m.index);
          break;
        }
      const attributes: Element["attributes"] = new Map();
      const rest = read.slice(first, to);
      for (const a of rest.matchAll(ATTRIBUTE)) {
        const value = a[2] ?? a[3] ?? a[4] ?? "";
        attributes.set(a[1] as string, { value, at: first + a.index });
      }
      const e: Element = { tag, start: m.index, open: from, end: from, attributes, up: at };
      this.all.push(e);
      for (const label of LABELS) {
        const a = attributes.get(label);
        const words = a && labelled(a.value);
        if (words) this.labels.push({ words, start: a.at, end: a.at + 1 });
      }
      if (ALONE.test(name) || /\/\s*$/.test(rest)) continue;
      e.end = end;
      at = e;
      count(tag, 1);
    }
    this.read(read, from, read.length, at);
  }

  /** The texts between two tags: what a template breaks is several. */
  private read(read: string, from: number, to: number, of: Element): void {
    let start = from;
    for (const said of read.slice(from, to).split(HOLE)) {
      const words = said.trim() ? readable(said) : null;
      if (words) {
        const text: Said = {
          words,
          start: start + said.length - said.trimStart().length,
          end: start + said.trimEnd().length,
        };
        this.texts.push(text);
        for (let e: Element | null = of, n = 0; e && n < 4; e = e.up, n++) {
          const level = /^h([1-6])$/i.exec(e.tag)?.[1];
          if (level) this.heads.push({ ...text, level: Number(level) });
        }
      }
      start += said.length + 1;
    }
  }

  /** The words of the screen written on these lines, a heading's first: between tags and in labels. */
  written(lines: ReadonlySet<number>): string[] {
    this.byLine ??= this.linesOfWords();
    const found = new Set([...lines].flatMap((n) => this.byLine?.get(n) ?? []));
    const heads = new Set(this.heads.flatMap((h) => (h.level <= 3 ? [h.start] : [])));
    const rank = (s: Said) => (heads.has(s.start) ? 0 : 1);
    const said = [...found].sort((a, b) => rank(a) - rank(b) || a.start - b.start);
    return [...new Set(said.map((s) => s.words))];
  }

  private byLine: Map<number, Said[]> | undefined;

  private linesOfWords(): Map<number, Said[]> {
    const out = new Map<number, Said[]>();
    for (const s of [...this.texts, ...this.labels])
      for (let n = this.lineOf(s.start); n <= this.lineOf(s.end - 1); n++) {
        const there = out.get(n);
        if (there) there.push(s);
        else out.set(n, [s]);
      }
    return out;
  }

  /** The words nearest to a line: of the element that starts on it, else of those it is in, the inner first. */
  near(line: number): { words: string; own: boolean } | null {
    const on = this.all[after(this.all, line, (e) => this.lineOf(e.start))];
    let from: Element = on && this.lineOf(on.start) === line ? on : this.root;
    if (from === this.root) {
      const last = this.all[after(this.all, line + 1, (e) => this.lineOf(e.start)) - 1];
      for (let e: Element | null = last ?? null; e; e = e.up)
        if (this.lineOf(Math.max(e.start, e.end - 1)) >= line) {
          from = e;
          break;
        }
    }
    const found = this.climb(from);
    return found && { words: found.words, own: found.far === 0 && from !== this.root };
  }

  /** The words of the element a name of the script is read in; `action` — it runs on a click, a key, a form sent. */
  reading(name: string): { words: string; action: boolean } | null {
    const said = new RegExp(`(?<![\\w$.-])${escapeRe(name)}(?![\\w$-])`, "g");
    for (const m of this.page.matchAll(said)) {
      const e = this.at(m.index);
      if (!e.up) continue;
      const before = this.page.slice(Math.max(e.start, m.index - 200), m.index);
      const action = m.index < e.open && /(?:\bon:?|@|v-on:)[\w:.|-]+=["'{]?[^"']*$/.test(before);
      const words = action ? this.pressed(e) : this.climb(e)?.words;
      if (words) return { words, action };
    }
    return null;
  }

  /**
   * The words of an element that has this id or wears this class: its own, else of the one it is in; of several, the one with
   * words the nearest (`far` — how many elements up they are).
   */
  worn(by: "id" | "class", name: string): { words: string; far: number } | null {
    let best: { words: string; far: number } | null = null;
    for (const e of this.all) {
      const wears = (e.attributes.get(by)?.value ?? "")
        .split(BETWEEN_CLASSES)
        // `status-<%= status %>` is every class that starts so.
        .some((c) => c === name || (c.length > 1 && c.endsWith("-") && name.startsWith(c)));
      const found = wears ? this.climb(e) : null;
      if (found && (!best || found.far < best.far)) best = found;
      if (best?.far === 0) break;
    }
    return best;
  }

  /** Where a component of this file's name is drawn here: the words it stands by. */
  around(component: string): string | null {
    const name = (s: string) => s.replace(/[-_]/g, "").toLowerCase();
    const own = name(component);
    for (const e of this.all) {
      const words = name(e.tag) === own ? this.climb(e)?.words : null;
      if (words) return words;
    }
    return null;
  }

  /** What sends a person or a form to an address with these steps: the words of the link or of the form's button. */
  asking(steps: readonly string[]): string | null {
    for (const e of this.all)
      for (const name of ASKS) {
        const own = stepsOf(e.attributes.get(name)?.value ?? "");
        const words = own.length && own.join("/") === steps.join("/") ? this.pressed(e) : null;
        if (words) return words;
      }
    return null;
  }

  /** What the whole page is called by: its heading, its title, its first words. */
  heading(): string | null {
    return this.wordsIn(this.root);
  }

  /** The button a form is sent by, or the words of the element pressed. */
  private pressed(form: Element): string | null {
    if (/^form$/i.test(form.tag))
      for (let i = this.all.indexOf(form) + 1; i < this.all.length; i++) {
        const b = this.all[i] as Element;
        if (b.start >= form.end) break;
        const words = /^button$/i.test(b.tag) ? this.wordsIn(b) : null;
        if (words) return words;
      }
    return this.climb(form)?.words ?? null;
  }

  /** The innermost element an offset is in. */
  private at(offset: number): Element {
    let e: Element | null = this.all[after(this.all, offset + 1, (x) => x.start) - 1] ?? null;
    while (e && e.end <= offset) e = e.up;
    return e ?? this.root;
  }

  private climb(from: Element): { words: string; far: number } | null {
    let far = 0;
    for (let e: Element | null = from; e; e = e.up, far++) {
      const words = this.wordsIn(e);
      if (words) return { words, far };
    }
    return null;
  }

  /** The first words inside an element: of a heading, else between tags, else in a label. */
  private wordsIn(e: Element): string | null {
    for (const said of [this.heads, this.texts, this.labels]) {
      const first = said[after(said, e.start, (s) => s.start)];
      if (first && first.start < e.end) return first.words;
    }
    return null;
  }
}

const ASKS = ["action", "formaction", "href", "hx-post", "hx-get", "hx-put", "hx-delete"];
