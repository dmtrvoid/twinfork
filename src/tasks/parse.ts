// Parsers of the two task formats: Drawbridge's `.moat/moat-tasks-detail.json` and the markdown
// Agentation's «Copy» button gives. Pure and tolerant: malformed input gives `[]` or loses the bad entry,
// nothing throws; a task without words is dropped. A leaf: only the types are imported.
import type { ImportedTask, TaskSource, TaskTarget } from "./types.js";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

/** `pathname + search` of a full URL or of a path; no origin, no hash. Null when it is neither. */
function pathOf(raw: string): string | null {
  const s = raw.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return u.pathname + u.search;
    } catch {
      return null;
    }
  }
  if (!s.startsWith("/")) return null;
  const hash = s.indexOf("#");
  return hash === -1 ? s : s.slice(0, hash);
}

/** A box when all four numbers are there. */
const box = (x?: number, y?: number, w?: number, h?: number): TaskTarget["rect"] =>
  x === undefined || y === undefined || w === undefined || h === undefined
    ? undefined
    : { x, y, w, h };

const rectOf = (v: unknown): TaskTarget["rect"] =>
  isObj(v)
    ? box(num(v.x), num(v.y), num(v.width) ?? num(v.w), num(v.height) ?? num(v.h))
    : undefined;

/** The array of tasks in a JSON text: the top level itself, `tasks`, or the first array-valued property. */
function jsonTasks(json: string): unknown[] | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (Array.isArray(data)) return data;
  if (!isObj(data)) return null;
  if (Array.isArray(data.tasks)) return data.tasks;
  return Object.values(data).find(Array.isArray) ?? null;
}

export function fromDrawbridge(
  json: string,
  serviceOf: (url: string) => string | null,
): ImportedTask[] {
  const out: ImportedTask[] = [];
  for (const raw of jsonTasks(json) ?? []) {
    if (!isObj(raw)) continue;
    if (str(raw.status)?.toLowerCase() === "done") continue;
    const id = str(raw.id);
    const text = str(raw.comment) ?? str(raw.content);
    const pageUrl = str(raw.pageUrl);
    const path = pageUrl === undefined ? null : pathOf(pageUrl);
    if (id === undefined || text === undefined || pageUrl === undefined || path === null) continue;
    const selector = str(raw.selector);
    const freeform = selector === undefined || selector === "freeform" || raw.target === null;
    const target: TaskTarget = {
      css: freeform ? null : selector,
      label: str(raw.elementLabel) ?? str(raw.title) ?? "",
    };
    const rect = rectOf(raw.boundingRect) ?? rectOf(raw.boundingBox);
    if (rect) target.rect = rect;
    const task: ImportedTask = {
      source: "drawbridge",
      sourceId: id,
      page: { app: serviceOf(pageUrl), path },
      target,
      text,
    };
    const shot = str(raw.screenshotPath);
    if (shot) task.screenshot = `.moat/${shot.replace(/^\.\//, "")}`;
    out.push(task);
  }
  return out;
}

const HTML_TAGS = new Set(
  (
    "a abbr article aside audio b blockquote body br button canvas caption code col dd details dialog div dl dt em " +
    "fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr html i iframe img input label legend li " +
    "main mark nav ol option p pre progress section select small span strong sub summary sup svg table tbody td " +
    "textarea tfoot th thead tr u ul video"
  ).split(" "),
);

const KEY_LINE = /^\s*(?:[-*+]\s+)?\*\*([^*:]+?):\*\*\s*(.*)$/;
const PAGE_HEADING = /^\s*#{1,6}\s*Page Feedback:\s*(.*?)\s*$/i;
const ENTRY_HEADING = /^\s*#{1,6}\s*(\d+)\.\s*(.*?)\s*$/;
const ANY_HEADING = /^\s*#{1,6}\s/;

/** One `## Page Feedback:` section: its page, the app it names, its entries. */
interface Section {
  path: string;
  app?: string;
  entries: Entry[];
}
interface Entry {
  label: string;
  fields: Map<string, string>;
}

function positionOf(v: string | undefined): TaskTarget["rect"] {
  const [x, y, w, h] = v?.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  return box(x, y, w, h);
}

function sectionsOf(markdown: string): Section[] {
  const sections: Section[] = [];
  let section: Section | null = null;
  let entry: Entry | null = null;
  let key: string | null = null; // the field whose value is still running
  for (const line of markdown.split(/\r?\n/)) {
    const page = line.match(PAGE_HEADING);
    if (page) {
      const path = pathOf((page[1] ?? "").replace(/^`|`$/g, ""));
      section = path === null ? null : { path, entries: [] };
      if (section) sections.push(section);
      entry = null;
      key = null;
      continue;
    }
    if (!section) continue;
    const head = line.match(ENTRY_HEADING);
    if (head) {
      entry = { label: head[2] ?? "", fields: new Map() };
      section.entries.push(entry);
      key = null;
      continue;
    }
    if (ANY_HEADING.test(line)) {
      entry = null;
      key = null;
      continue;
    }
    const kv = line.match(KEY_LINE);
    if (kv) {
      const name = (kv[1] ?? "").trim().toLowerCase();
      const value = kv[2] ?? "";
      if (name === "app") section.app = value.trim();
      if (entry) {
        entry.fields.set(name, value);
        key = name;
      } else key = null;
    } else if (entry && key !== null) {
      entry.fields.set(key, `${entry.fields.get(key) ?? ""}\n${line}`);
    }
  }
  return sections;
}

export function fromAgentation(markdown: string, apps: string[]): ImportedTask[] {
  const seen = new Map<string, number>();
  const out: ImportedTask[] = [];
  for (const section of sectionsOf(markdown)) {
    const app =
      section.app && apps.includes(section.app)
        ? section.app
        : (apps.length === 1 && apps[0]) || null;
    for (const e of section.entries) {
      const text = e.fields.get("feedback")?.trim();
      if (!text) continue;
      const css = str(e.fields.get("location"));
      const base = `${section.path}|${css ?? e.label}`;
      const k = (seen.get(base) ?? 0) + 1;
      seen.set(base, k);
      const target: TaskTarget = { css: css ?? null, label: e.label };
      const word = e.label.match(/^[a-z][a-z0-9]*/)?.[0];
      if (word && HTML_TAGS.has(word)) target.tag = word;
      const near = str(e.fields.get("selected text")) ?? str(e.fields.get("nearby text"));
      if (near) target.text = near;
      const rect = positionOf(e.fields.get("position"));
      if (rect) target.rect = rect;
      const source = str(e.fields.get("source"));
      if (source) target.source = source;
      out.push({
        source: "agentation",
        sourceId: k === 1 ? base : `${base}#${k}`,
        page: { app, path: section.path },
        target,
        text,
      });
    }
  }
  return out;
}

export function sniff(text: string): TaskSource | null {
  const t = text.trim();
  if (t.startsWith("[") || t.startsWith("{")) return jsonTasks(t) ? "drawbridge" : null;
  return /^\s*#{1,6}\s*Page Feedback:/im.test(t) ? "agentation" : null;
}
