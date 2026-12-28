// What an item of the review is, said once — for every kind of subject (an element, a file, an API
// or a database finding, a schema object, a page, a data root, a step the engine could not
// repeat). The panel's row and its selected item, the item sheet and `feedback.md` all read this
// one description: the headline, the line under it, where it is, what will go to the agent, and the
// lines the agent reads. A new kind of item (a task) is one more row in `FAMILY` and one
// more case in `describeSubject`, not an edit in four screens.
// Pure: strings and small structures, no markup — the screens dress them.

import { fileFor } from "../basetests/command.js";
import { isCriticalTest, RUN_LETTERS } from "../basetests/types.js";
import { textChange } from "../compare/labels.js";
import { type BaseTestEntry, type Entry, isBackendEntry, isOffPage } from "../compare/list.js";
import { differsByPage, isElement, namedPage, pagesOf } from "../compare/one-change.js";
import { describeStep } from "../compare/steps.js";
import type { DiffItem } from "../compare/types.js";
import type { DataRoot, ValuePair } from "../data/types.js";
import { legLine } from "../data/words.js";
import { shellQuote } from "../shell.js";
import { BASE_TESTS_WORDS } from "../text/basetests-words.js";
import {
  chainPairText,
  LEG_WORD,
  LEGS,
  NO_CODE,
  ORIGIN_WORD,
  oneVersionTask,
  pairText,
  placeText,
  probableCaveat,
  probablyLine,
  ROLE_WORD,
  unknownLegLine,
  verdictWord,
} from "../text/data-words.js";
import { EDIT_WORDS } from "../text/edit-words.js";
import { clip, counted } from "../text/labels.js";
import { NO_CHANGE } from "../text/no-change-words.js";
import { ONE_CHANGE } from "../text/one-change-words.js";
import { FILE_CARD, TASK_CHECK, TASK_TOOL } from "../text/review-words.js";
import { UNSHOWN } from "../text/unshown-words.js";
import { FAMILY, type SubjectFamily } from "./kinds.js";
import { code, indent } from "./markdown.js";
import { codeLabel, DATA_PACKAGE_NOTE, LINE } from "./package.js";
import { resultOf } from "./signature.js";
import type { EditSubject, EffectRef, Subject, TaskSubject } from "./types.js";

/** The families of subjects: what they have in common is what the description says alike. */
export type { SubjectFamily };
export const familyOf = (subject: Subject): SubjectFamily => FAMILY[subject.kind];

// Which places of the branch map leave a file for the person to decide on lives with the rest of the count
// (./counting.ts): one table of what counts; read from here as before.
export { fileWait, fileWaits } from "./counting.js";

/**
 * Where an entry is, said as a page when it has one: an element's page; the page an API item was found on. One with no
 * page (a schema change; an API item an early round saved without it) — the name of its group, as before format 2.
 */
const placeOf = (e: Entry): string =>
  e.page ||
  (e.kind === "test"
    ? BASE_TESTS_WORDS.fb.page
    : isBackendEntry(e)
      ? OFF_PAGE_GROUP.api
      : OFF_PAGE_GROUP.schema);

/** The words `page` held for an item no page shows before review format 2 (`feedback.md` keeps them). */
const OFF_PAGE_GROUP = { api: "API", schema: "Database" } as const;

/**
 * The subject is an entry of the list. A file (the «Branch» tab) and a task (what the person
 * asked for, not what changed) are review items the list neither shows nor syncs.
 */
export const isEntry = (subject: Subject): subject is Entry =>
  subject.kind !== "file" && subject.kind !== "task" && subject.kind !== "edit";

export const isEdit = (subject: Subject): subject is EditSubject => subject.kind === "edit";

export const isTask = (subject: Subject): subject is TaskSubject => subject.kind === "task";

/**
 * Born of the person's actions in a session — «versions diverged», «not mirrored»: it lives as long as the
 * versions' databases that hold those actions.
 */
export const isSessionAction = (subject: Subject): boolean =>
  subject.kind === "diverged" || subject.kind === "unrepeated";

/** What the comparison found at a task's element (`TaskSubject.link`). */
export type TaskFound = "rewritten" | "changed" | "nothing" | "not-found";

/**
 * The page not compared element by element, else changes there, nothing in the markup, or no
 * element: the selector (and the text) matched nothing, or a target with neither a selector nor a box. A free-form
 * area is linked by its box, so it is never «not found». null — not linked yet.
 */
export function taskFound(s: TaskSubject): TaskFound | null {
  const l = s.link;
  if (!l) return null;
  if (l.compared === "rewritten") return "rewritten";
  if (l.anchor === null && (s.target.css || !s.target.rect)) return "not-found";
  return l.entries.length ? "changed" : "nothing";
}

/** Text of the sentence: plain pieces, and pieces a screen shows as code (a path, a file name). */
export type Piece = string | { mono: string };

/** The pieces as one plain text. */
export const piecesText = (pieces: Piece[]): string =>
  pieces.map((p) => (typeof p === "string" ? p : p.mono)).join("");

/** The scenario that leads to the page of an item, if the caller knows one. */
export type ScenarioOf = (page: string) => string | undefined;

export interface SubjectContext {
  /** The changed files of the branch the item's page loaded (`ReviewItem.files`). */
  files?: string[];
  scenario?: ScenarioOf;
  /** Of an edit: the differences that come from it (`EditSubject.shown`, `answered`), as the review has them. */
  evidence?: readonly Entry[];
}

export interface SubjectDescription {
  family: SubjectFamily;
  /** The name: «Button “Create task”», a file's name, «GET /api/projects». */
  title: string;
  /** The text of an element that changed, shown as «before → after» in the row's headline. */
  change: { before: string; after: string } | null;
  /** The entry's own line (what changed), as stored. */
  detail: string;
  /** The state was seen again and no longer differs. */
  gone: boolean;
  /** The line under the headline: «no longer differs» for a gone item, else what changed. */
  subtitle: string;
  /** Where it is: the page and the state in it, or the file's path. */
  where: string;
  /** What goes to the agent with a remark, in words (the sheet's hint). */
  sends: Piece[];
  /** The lines of `feedback.md` under the item's heading: where it is and what changed. */
  lines: string[];
  /** The item as a line under «Accepted» of `feedback.md`. */
  accepted: string;
  /** What an accept keeps for the history (`PersonVerdict.was`): «Expenses → Website», «+12 −3». */
  acceptedAs: string;
}

export const GONE = "no longer differs";

/** «The agent gets: this element, page /x and branch files (2).» */
function sendsOf(subject: Subject, files: string[]): Piece[] {
  if (subject.kind === "file") {
    const name = subject.path.split("/").pop() ?? subject.path;
    return ["The agent gets file ", { mono: name }, "."];
  }
  if (subject.kind === "data") return [DATA_PACKAGE_NOTE];
  if (subject.kind === "task") {
    return ["The agent gets: the task, its element and page ", { mono: subject.page.path }, "."];
  }
  if (subject.kind === "edit") {
    const seen = subject.shown.length
      ? ` and what it showed on screen (${counted(subject.shown.length, "place", "places")})`
      : "";
    return [`The agent gets: this change, its lines in the code${seen}.`];
  }
  if (subject.kind === "no-change") {
    return [
      "The agent gets: its scenario ",
      { mono: NO_CHANGE.file(subject.scenario) },
      " and that both versions end the same.",
    ];
  }
  if (isOffPage(subject)) {
    const near = files.length > 0 ? `, branch files nearby (${files.length})` : "";
    return [`The agent gets: the item and its difference${near}.`];
  }
  const steps = subject.route?.steps.length ?? 0;
  const parts: Piece[][] = [["this element"], ["page ", { mono: subject.page }]];
  if (steps > 0) parts.push([`the route to it (${counted(steps, "step", "steps")})`]);
  if (files.length > 0) parts.push([`branch files the page loaded (${files.length})`]);
  const out: Piece[] = ["The agent gets: "];
  parts.forEach((p, n) => {
    if (n > 0) out.push(n === parts.length - 1 ? " and " : ", ");
    out.push(...p);
  });
  out.push(".");
  return out;
}

const pairs = (vs: ValuePair[]) => vs.map(chainPairText).join("; ");

/**
 * The package for the agent: where the value broke, the numbers of both versions, the chain. An
 * unknown root says why Twinfork cannot tell (what of the server it did not see), and its place
 * in the code is only where the front changed — the agent is asked to check the server too.
 */
function dataLines(root: DataRoot): string[] {
  if (root.verdict === "file") return fileLines(root);
  const unknown = root.verdict === "unknown";
  const caveat = probableCaveat(root);
  // An unknown root's sentence already says «Root cause unknown, because …»: the line
  // gives the verdict's word and the reason once.
  // A verdict matched by value says so first: «Probably backend · matched by value, not by field name».
  const cause = unknown
    ? `${ORIGIN_WORD.unknown} — ${root.noEvidence ?? root.sentence}`
    : `${caveat ? probablyLine(root.verdict, caveat) : ORIGIN_WORD[root.verdict]} — ${root.sentence}`;
  const lines = [
    `- ${LINE.cause}: ${cause}`,
    `- ${LINE.leg}: ${root.leg ? LEG_WORD[root.leg] : unknownLegLine(root.writtenIn ? root.noEvidence : undefined)}`,
    ...LEGS.map((l) => `- ${LEG_WORD[l]}: ${legLine(root, l)}`),
    `- ${LINE.value}: ${root.label}`,
    ...root.values.map((v) => `  - ${pairText(v)}`),
  ];
  const where = root.code
    ? `- ${codeLabel(unknown)}: ${code(placeText(root.code))}${root.code.name ? ` (${root.code.name})` : ""}`
    : `- ${LINE.code}: ${root.noCode ?? NO_CODE.prod}`;
  lines.push(where);
  const r = root.request;
  if (r) {
    const what = r.field ?? r.param;
    lines.push(`- ${LINE.request}: ${r.method} ${code(r.path)}${what ? ` · ${what}` : ""}`);
  }
  lines.push(`- ${LINE.chain} (request to screen):`);
  for (const link of root.chain) {
    const parts = [
      link.input.length ? `in: ${pairs(link.input)}` : "",
      link.output.length ? `out: ${pairs(link.output)}` : "",
      link.note ?? "",
    ].filter(Boolean);
    const at = link.code ? ` ${code(placeText(link.code))}` : "";
    lines.push(
      `  - [${ROLE_WORD[link.role]}] ${link.name}${at}${parts.length ? ` — ${parts.join("; ")}` : ""}`,
    );
  }
  lines.push(
    `- ${LINE.effect} (${root.echo.length}): changed following the ${ROLE_WORD.root}, do not fix separately`,
  );
  for (const e of root.echo)
    lines.push(`  - ${code(e.page)} · ${e.label}: ${e.value.base} → ${e.value.branch}`);
  const first = root.values[0];
  const change = first ? `from ${first.base} to ${first.branch}` : "between the versions";
  const rest = `explain why the value changed ${change}, using these numbers; do not fix the ${ROLE_WORD.echo} separately.`;
  lines.push(
    unknown && root.writtenIn
      ? `- ${LINE.task}: ${oneVersionTask(root.noEvidence ?? "", root.writtenIn.side === "base" ? "branch" : "base", rest)}`
      : unknown
        ? `- ${LINE.task}: ${unseenServer(root)}; ${rest}`
        : `- ${LINE.task}: read the code at the ${ROLE_WORD.root} and ${rest}`,
  );
  return lines;
}

/** Why a root is unknown, as the agent is told to look. */
const unseenServer = (root: DataRoot): string =>
  `Twinfork did not see what the server sent (${root.noEvidence ?? "see above"}) — check both frontend and server`;

/**
 * A data file's root for the agent — the file, which of its keys move how many values, the values that moved with it.
 * No request and no chain: the file reached the page through the code that reads it.
 */
function fileLines(root: DataRoot): string[] {
  const keys = Object.entries(root.file?.keys ?? {}).map(([k, n]) => `${code(k)} ${n}`);
  const lines = [
    `- ${LINE.cause}: ${ORIGIN_WORD.file} — ${root.sentence}`,
    `- ${LINE.code}: ${(root.file?.paths ?? [root.code?.file ?? root.label]).map((p) => code(p)).join(", ")}`,
    ...(keys.length ? [`- Keys that move them: ${keys.join(" · ")}`] : []),
    `- ${LINE.effect} (${root.echo.length}): their values come from the file`,
  ];
  for (const e of root.echo)
    lines.push(`  - ${code(e.page)} · ${e.label}: ${e.value.base} → ${e.value.branch}`);
  lines.push(
    `- ${LINE.task}: the values on screen follow the file — say whether the file's values are the intended ones; the code that draws them is a separate question`,
  );
  return lines;
}

/**
 * Where a task points, as the tool saw it on main: the page, the element (its selector, else the
 * box of a free-form area), what the tool read of it, and where it came from. The task's words are
 * the item's remark, told after these lines like any remark.
 */
function taskLines(s: TaskSubject): string[] {
  const t = s.target;
  const app = s.page.app ? ` (app ${code(s.page.app)})` : "";
  const out = [`- Page: ${code(s.page.path)}${app}`];
  const seen = [t.tag, t.text ? `text “${clip(t.text, 60)}”` : ""].filter(Boolean).join(", ");
  const r = t.rect;
  const box = r
    ? `${Math.round(r.w)}×${Math.round(r.h)} at (${Math.round(r.x)}, ${Math.round(r.y)})`
    : "";
  if (t.css) out.push(`- Element: ${code(t.css)}${seen ? ` (${seen})` : ""} — selector on main`);
  else out.push(`- Area: ${box || "no selector"}${seen ? ` (${seen})` : ""}`);
  if (t.source) out.push(`- Source: ${code(t.source)}`);
  const shot = s.screenshot ? `; screenshot ${code(s.screenshot)}` : "";
  out.push(`- Set in: ${TASK_TOOL[s.source]} (id ${code(s.sourceId)})${shot}`);
  // Phase 2: what the comparison found there — «no change» with a «done» is what the person sends back.
  const l = s.link;
  if (l) {
    const found = {
      rewritten: TASK_CHECK.rewritten,
      "not-found": TASK_CHECK.notFound,
      changed: TASK_CHECK.changed(counted(l.entries.length, "item", "items")),
      nothing: TASK_CHECK.nothing,
    }[taskFound(s) ?? "nothing"];
    out.push(`- Review (round ${l.round}): ${found}`);
  }
  return out;
}

/**
 * A test of base that fails on the branch's code, for the agent: what failed, what the branch's version reads, the
 * diff and how to run base's version. The files the branch changed with it are `Where to look` (the item's `files`).
 */
function testLines(s: BaseTestEntry): string[] {
  const fb = BASE_TESTS_WORDS.fb;
  const deleted = s.change === "deleted";
  const what = deleted ? fb.whatDeleted : (fb.whatKind[s.change] ?? fb.what);
  const out = [`- Page: ${code(fb.page)}`, `- What changed: ${what}`];
  if (isCriticalTest(s)) out.push(`- Critical: ${fb.critical}`);
  if (s.signals?.length)
    out.push(`- ${fb.signals}:`, ...s.signals.map((g) => `  - ${BASE_TESTS_WORDS.signal[g] ?? g}`));
  const runs = RUN_LETTERS.filter((r) => s.runs?.[r] !== undefined);
  if (runs.length)
    out.push(
      `- ${fb.runs}:`,
      ...runs.map(
        (r) =>
          `  - ${r.toUpperCase()} — ${BASE_TESTS_WORDS.run[r]}: ${s.runs?.[r] ? BASE_TESTS_WORDS.runGreen : BASE_TESTS_WORDS.runRed}`,
      ),
    );
  out.push(`- File: ${code(s.file)}`);
  if (s.failing.length) {
    out.push(`- ${fb.failing}:`);
    for (const f of s.failing)
      out.push(`  - ${code(f.name)}${f.message ? ` — ${indent(f.message, "    ")}` : ""}`);
  } else if (s.didNotLoad) {
    out.push(`- ${fb.failing}: ${fb.notLoaded}`);
  }
  if (s.branchFailing?.length) {
    out.push(`- ${fb.branchFailing}:`);
    for (const f of s.branchFailing)
      out.push(`  - ${code(f.name)}${f.message ? ` — ${indent(f.message, "    ")}` : ""}`);
  }
  if (deleted) out.push(`- ${fb.gone}`);
  else if (s.branchTests.length) out.push(`- ${fb.reads}: ${s.branchTests.map(code).join(", ")}`);
  // a fence longer than any run of backticks in the diff (a test of markdown output has its own)
  const fenced = (label: string, diff: string): string[] => {
    const longest = Math.max(0, ...(diff.match(/`+/g) ?? []).map((r) => r.length));
    const fence = "`".repeat(Math.max(3, longest + 1));
    return [
      `- ${label}:`,
      "",
      `  ${fence}diff`,
      ...diff.split("\n").map((l) => `  ${l}`),
      `  ${fence}`,
    ];
  };
  if (s.diff) out.push(...fenced(fb.diff, s.diff));
  for (const d of s.codeDiffs ?? [])
    if (d.diff) out.push(...fenced(`${fb.codeDiff} · ${code(d.path)}`, d.diff));
  if (s.code.length)
    out.push(
      `- ${fb.code}: ${s.code.map((c) => `${code(c.path)} (+${c.added} −${c.removed})`).join(", ")}`,
    );
  out.push(
    `- How to check: ${fb.check(code(`${s.command} ${shellQuote(fileFor(s.command, s.file))}`))}`,
  );
  return out;
}

/**
 * An edit for the agent: what kind of change it is, its lines, and every difference it was seen by — a number that moved
 * with the whole of its way, as when that difference was an item of its own.
 */
function editLines(
  s: EditSubject,
  all: readonly Entry[],
  scenario: ScenarioOf | undefined,
): string[] {
  const answered = new Set(s.answered?.map((a) => a.uid));
  const evidence = all.filter((e) => !answered.has(e.uid));
  const at = (p: EditSubject["parts"][number]): string => {
    const [a, b] = p.end >= p.start ? [p.start, p.end] : [p.start, p.start];
    const where = b > a ? `lines ${a}–${b}` : `line ${a}`;
    return `${code(p.file)} ${p.end >= p.start ? where : `${where} (removed)`}`;
  };
  const out = [`- What changed: ${s.detail}`, `- ${LINE.code}: ${s.parts.map(at).join(", ")}`];
  if (s.tier === "nothing") out.push(`- ${EDIT_WORDS.nothingForAgent}`);
  for (const n of s.notes ?? []) if (n.reads) out.push(`- ${UNSHOWN.stillRead(n.reads)}`);
  for (const c of s.checks ?? [])
    out.push(`- ${EDIT_WORDS.checkForAgent(code(NO_CHANGE.file(c)))}`);
  for (const r of s.rows ?? []) out.push(`- ${code(r.file)} ${FILE_CARD.changesRows(r.counts)}`);
  const told = (e: Entry, under: string) => {
    out.push(`${under}- ${e.label}`);
    // What to do is the person's word on the edit; where nobody looked is told all the same.
    for (const l of lines(e, scenario))
      if (!l.startsWith(`- ${LINE.task}:`)) out.push(`${under}  ${l}`);
  };
  for (const e of all) if (answered.has(e.uid)) told(e, "");
  if (!evidence.length) {
    const pages = (s.looked ?? []).map(code);
    const opened = pages.length ? ` ${EDIT_WORDS.openedOn(pages)}` : "";
    if (s.led?.how === "ran") return [...out, `- ${EDIT_WORDS.ranForAgent}`];
    if (s.alone || s.led) return [...out, `- ${EDIT_WORDS.newInBranchForAgent}`];
    if (s.drawn) return [...out, `- ${EDIT_WORDS.drawnSame}${opened}`];
    if (s.been) return [...out, `- ${EDIT_WORDS.shownBefore}`];
    if (s.unread?.length)
      return [...out, ...EDIT_WORDS.unread(s, (on) => on.map(code)).map((l) => `- ${l}`)];
    return [...out, `- ${pages.length ? EDIT_WORDS.notThere(pages) : EDIT_WORDS.notShown}`];
  }
  out.push(`- On screen (${evidence.length}):`);
  for (const e of evidence) {
    told(e, "  ");
    if (e.kind === "data" && e.root.verdict === "unknown")
      out.push(`    - ${unseenServer(e.root)}`);
  }
  return out;
}

/** Where an item is and what changed in it, as «- …» lines. */
function lines(
  subject: Subject,
  scenario: ScenarioOf | undefined,
  evidence: readonly Entry[] = [],
): string[] {
  if (subject.kind === "edit") return editLines(subject, evidence, scenario);
  if (subject.kind === "file") {
    return [`- File: ${code(subject.path)} (+${subject.added} −${subject.removed})`];
  }
  if (subject.kind === "data") return dataLines(subject.root);
  if (subject.kind === "task") return taskLines(subject);
  if (subject.kind === "test") return testLines(subject);
  if (subject.kind === "no-change") {
    return [
      `- Scenario: ${code(NO_CHANGE.file(subject.scenario))} — ${NO_CHANGE.said}`,
      `- Page at its end: ${code(subject.page)}`,
    ];
  }
  const s = subject;
  const out: string[] = [];
  const place = placeOf(s);
  const where = s.state ? `${code(place)}, ${s.state}` : code(place);
  const key = "item" in s ? s.item.key : undefined;
  out.push(`- Page: ${where}${key ? `; element ${code(key)}` : ""}`);
  // An element over pages is said as the page it names, with that page's own result; the
  // diff item it keeps tells its changes only when it is that page's (it may be of the last page it was on screen on).
  const own = isElement(s) ? namedPage(s) : undefined;
  const detail = own?.detail ?? s.detail;
  const item = "item" in s && (!own || resultOf({ ...s, ...own }) === own.content) ? s.item : null;
  const rows = item?.repeat?.values;
  if (rows) {
    // A «values differ» item: what changed, then every row's values (the agent sees them all).
    out.push(`- What changed: ${detail}`);
    out.push(`- Rows (${rows.length}):`);
    for (const r of rows) out.push(`  - ${r.row ? `${r.row}: ` : ""}“${r.before}” → “${r.after}”`);
  } else if (detail) out.push(`- ${"item" in s ? "Before → after" : "What changed"}: ${detail}`);
  if (item && !rows) {
    for (const c of item.changes) {
      const spelled =
        (c.before ?? "") !== "" &&
        detail.includes(c.before ?? "") &&
        detail.includes(c.after ?? "");
      if (c.field === "text" && !spelled && (c.before !== undefined || c.after !== undefined)) {
        out.push(`- Text: “${c.before ?? ""}” → “${c.after ?? ""}”`);
      }
    }
  }
  const others = isElement(s) ? pagesOf(s).filter((p) => p.page !== s.page) : [];
  if (others.length) {
    out.push(`- ${ONE_CHANGE.alsoOn(others.length)}`);
    for (const p of others) out.push(`  - ${code(p.page)}: ${p.detail || p.label}`);
  }
  const way = s.route?.steps.length
    ? s.route.steps.map((t) => describeStep(t.step)).join(" → ")
    : `go to ${place}`;
  // A block seen on load (no steps) needs no scenario to get to it: naming one only misleads.
  const named = s.route?.steps.length ? scenario?.(place) : undefined;
  out.push(`- How to get there: ${way}${named ? ` (scenario ${code(named)})` : ""}`);
  return out;
}

/** The item as a line under «Accepted». */
function acceptedLine(s: Subject): string {
  if (s.kind === "file") return `- ${code(s.path)} (+${s.added} −${s.removed})`;
  if (s.kind === "data") {
    const first = s.root.values[0];
    return `- ${s.label} on ${code(s.page)} — ${verdictWord(s.root.verdict, !!probableCaveat(s.root))}${first ? `: ${pairText(first)}` : ""}`;
  }
  if (s.kind === "edit") return `- ${s.label}${s.detail ? ` — ${s.detail}` : ""}`;
  if (s.kind === "task") return `- Task on ${s.label}, ${code(s.page.path)} — ${s.detail}`;
  // An element over pages — the page it names with its result, how many more, and that they differ.
  const pages = isElement(s) ? pagesOf(s) : [];
  const own = isElement(s) ? namedPage(s) : undefined;
  const label = own?.label ?? s.label;
  const said = own?.detail ?? s.detail;
  const more = pages.length > 1 ? ` ${ONE_CHANGE.andMore(pages.length - 1)}` : "";
  const differs = isElement(s) && differsByPage(s) ? ` (${ONE_CHANGE.differs})` : "";
  return `- ${label} on ${code(placeOf(s))}${more}${said ? ` — ${said}` : ""}${differs}`;
}

/** What the person accepted, in one line for the history: its change, else its name. */
function acceptedAs(s: Subject): string {
  if (s.kind === "file") return `+${s.added} −${s.removed}`;
  if (s.kind === "data") {
    const v = s.root.values[0];
    return v ? `${v.base} → ${v.branch}` : s.label;
  }
  if (s.kind === "edit") return s.label;
  // An element over pages — the result of the page it names, then the pages.
  const e = isEntry(s) && isElement(s) ? s : null;
  const own = e && namedPage(e);
  const said = own ? own.detail || own.label : s.detail || s.label;
  const pages = e ? pagesOf(e).length : 1;
  if (pages < 2) return said;
  const differs = e && differsByPage(e) ? ` · ${ONE_CHANGE.differs}` : "";
  return `${said}${differs} · ${ONE_CHANGE.pages(pages)}`;
}

/** «2 more like this» after a row that stands for several alike (a repeated element, ×N). */
const repeatNote = (item: DiffItem): string =>
  item.repeat && !item.repeat.values ? ` · ${item.repeat.count - 1} more like this` : "";

/** The parts of the description every row needs; the lines and the sentence are made when read. */
type Head = Omit<SubjectDescription, "sends" | "lines" | "accepted" | "acceptedAs">;

function headOf(subject: Subject): Head {
  const gone = "gone" in subject && subject.gone === true;
  const family = familyOf(subject);
  const title = subject.label;
  const detail = subject.detail;
  const flat = (where: string): Head => ({
    family,
    title,
    change: null,
    detail,
    gone,
    subtitle: gone ? GONE : detail,
    where,
  });
  if (subject.kind === "file") return flat(subject.path);
  if (subject.kind === "edit") {
    const { was, text } = subject.title;
    const head = flat(subject.everywhere ? "" : subject.places.join(", "));
    return was === undefined ? head : { ...head, change: { before: was, after: text } };
  }
  if (isTask(subject)) {
    // «/expenses in web»; without an app the path stands for any web app.
    const { app, path } = subject.page;
    return flat(app ? `${path} in ${app}` : path);
  }
  const place = placeOf(subject);
  const where = subject.state ? `${place} · ${subject.state}` : place;
  if (subject.kind === "data") {
    const { root } = subject;
    const caveat = probableCaveat(root);
    const said = caveat ? probablyLine(root.verdict, caveat) : root.sentence;
    const subtitle = gone ? GONE : said;
    return { family, title, change: null, detail, gone, subtitle, where };
  }
  if (!isElement(subject)) return flat(where);
  const { item } = subject;
  const more = repeatNote(item);
  // A «values differ» item has no one change: its name says the field, its rows are under it.
  const change = subject.kind === "changed" && !item.repeat?.values ? textChange(item) : null;
  // A text change is the headline itself, so the line under it names the element; else the line
  // says what changed. An item that no longer differs says that, and shows no change.
  const subtitle =
    change && !gone
      ? `${item.label}${more}`
      : `${gone ? GONE : shownDetail(subject.kind, item.detail)}${more}`.replace(/^ · /, "");
  return { family, title, change, detail, gone, subtitle, where };
}

/** What a removed or added element is, in words: its tile's «−» alone was not read. */
const BLOCK_WORD: Partial<Record<string, string>> = {
  removed: "removed in branch",
  added: "added in branch",
};
/** The details that only restate where the element is — the word says it better. */
const RESTATED = new Set(["", "visible on base", "same in all"]);

/**
 * The line under a row's name: a removed or added element says so first — «removed in branch · 15 more like this», not
 * «same in all» (the branch's lost «View notes» read as a group of alike). Only the shown line: the item's `detail`
 * is in its accept's signature (review/signature.ts) and stays as it is.
 */
function shownDetail(kind: string, detail: string): string {
  const word = BLOCK_WORD[kind];
  if (!word) return detail;
  return RESTATED.has(detail) ? word : `${word} · ${detail}`;
}

/**
 * The description of a subject. The row's headline is cheap and always there; the sentence for the
 * agent and the lines of `feedback.md` are made when they are read (a list calls this per row).
 */
export function describeSubject(subject: Subject, ctx: SubjectContext = {}): SubjectDescription {
  return {
    ...headOf(subject),
    get sends() {
      return sendsOf(subject, ctx.files ?? []);
    },
    get lines() {
      return lines(subject, ctx.scenario, ctx.evidence);
    },
    get accepted() {
      return acceptedLine(subject);
    },
    get acceptedAs() {
      return acceptedAs(subject);
    },
  };
}

/**
 * What goes to the agent with an objection to an Effect (the sheet's hint): the Effect and its numbers, the Root cause with its
 * place and chain — and that the root stays accepted while the branch is not ready until the objection is withdrawn.
 */
export function objectionSends(root: DataRoot, effect: EffectRef): Piece[] {
  const numbers = effect.value ? ` (${effect.value.base} → ${effect.value.branch})` : "";
  const out: Piece[] = [
    `The agent gets: ${ROLE_WORD.echo} ${effect.label}, its numbers in both versions${numbers} and the ${ROLE_WORD.root} — ${root.label}`,
  ];
  if (root.code) {
    const name = root.code.file.split("/").pop() ?? root.code.file;
    out.push(", ", { mono: `${name}:${root.code.line}` });
  }
  out.push(
    `, with its chain. ${root.label} stays accepted if you accepted it; the branch is “not ready” until you withdraw the objection.`,
  );
  return out;
}
