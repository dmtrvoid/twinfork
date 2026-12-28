// An edit of the keeper's map as the review keeps it (an `EditSubject`), and which edit each difference of the screen comes
// from (`ReviewItem.edits`). The same edit in the next round keeps its id (edit-again.ts). The keeper's side only.
import { type Entry, explainOf, isBackendEntry, isElement } from "../compare/list.js";
import { lineKey, unitsOf } from "../compare/rework-words.js";
import { changesByItself } from "../review/counting.js";
import { signatureOf } from "../review/signature.js";
import { describeSubject, isEntry } from "../review/subject.js";
import type {
  EditEvidence,
  EditMark,
  EditSubject,
  LedBy,
  ReviewItem,
  TestsProof,
} from "../review/types.js";
import { pathname } from "../text/address.js";
import {
  alikeLine,
  cameOrWent,
  type EditTitle,
  editLine,
  editTitle,
  titleLine,
} from "../text/edit-name-words.js";
import { markOf, namedAgain } from "./edit-again.js";
import { ranOf } from "./edit-ran.js";
import type { EditLines, NotRun } from "./edit-seen.js";
import { screenWordsOf } from "./edit-touches.js";
import type { EditedFile } from "./edits.js";
import type { MapEdit } from "./edits-seen.js";
import { showsApp, visitOf } from "./link.js";
import { type RefactoringNote, refactoringOf } from "./refactoring-note.js";
import { matches } from "./templates.js";
import type { MapFile } from "./types.js";

/** The edits with the ids they live on as: those the review knows keep theirs. */
export function withUids(
  edits: readonly MapEdit[],
  files: readonly EditedFile[],
  items: readonly ReviewItem[],
  base: string,
): MapEdit[] {
  const marks = new Map(edits.map((e) => [e, markOf(e, files)] as const));
  const before = items.flatMap((i) =>
    i.subject.kind === "edit"
      ? [{ uid: i.id, mark: i.subject.mark, sameBase: i.subject.base === base }]
      : [],
  );
  const uids = namedAgain(before, [...marks.values()]);
  const byEdit = new Map([...marks.keys()].map((e, k) => [e, uids[k]]));
  return edits.map((e) => {
    const uid = byEdit.get(e);
    const mark = marks.get(e);
    return uid && mark ? { ...e, uid, mark } : e;
  });
}

/** What the code around the edits says, for the line under their names. */
export interface AroundEdits {
  mapped: readonly MapFile[];
  /** The pages open in both versions (`pageKey`): by a document of their own, or reached inside the app. */
  visited: readonly string[];
  /** The branch's files with their texts: the edits were read from them. */
  texts: readonly EditedFile[];
  /** The addresses the server answers by these lines. */
  answers(parts: MapEdit["parts"]): readonly string[];
  /** What the branch's intent note calls refactoring; absent — nothing. */
  refactorings?: readonly RefactoringNote[];
  /** What the tests of both versions say of an edit in these files; absent — no tests are run. */
  tests?(files: readonly string[]): TestsProof;
  base: string;
  /** The page told what it drew, and none of the edit's code ran there (edit-ran.ts `notRunOn`). */
  notRun?: NotRun;
  /** The edits (uids) the person was led to on this commit. */
  led?: ReadonlyMap<string, LedBy>;
  /** The edits (uids) looked for everywhere on this commit, with no way to them found (places/sought.ts). */
  sought?: ReadonlySet<string>;
}

/** The edits as the review keeps them; `items` — the review's, for what they showed. */
export function editSubjects(
  edits: readonly MapEdit[],
  items: readonly ReviewItem[],
  around: AroundEdits,
): EditSubject[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const held = new Map<string, number>();
  for (const e of edits)
    for (const u of [...(e.shown ?? []), ...sureAnswers(e)]) held.set(u, (held.get(u) ?? 0) + 1);
  /** Another value each time, and what follows it. */
  const varies = (s: Entry): boolean => {
    const root = "under" in s && s.under ? byId.get(s.under)?.subject : undefined;
    return changesByItself(s) || (!!root && changesByItself(root));
  };
  const words = screenWordsOf(
    around.mapped.map((f) => ({
      plus: (f.addedLines ?? []).map((l) => l.text),
      minus: (f.removedLines ?? []).map((l) => l.text),
    })),
  );
  const open = [...around.visited.map(visitOf), ...pagesOfFinds(items)];
  const subjects = edits.flatMap((e): EditSubject[] => {
    if (!e.uid || !e.mark) return [];
    if (e.tier === "basket") return [basketOf(e, e.uid, e.mark, around.base)];
    const tied = (e.shown ?? []).flatMap((u) => {
      const s = byId.get(u)?.subject;
      return s && isEntry(s) ? [s] : [];
    });
    const checks = tied.flatMap((s) => (s.kind === "no-change" ? [s.scenario] : []));
    const seen = tied.filter((s) => s.kind !== "no-change");
    const said = saidBy(
      seen,
      (s) => (held.get(s.uid) ?? 0) < 2,
      (s) => madeIn(s, e.lines?.[s.uid]),
    );
    const title = editTitle(e.words, { ...e.name, kind: said?.kind ?? e.name.kind }, said?.title);
    const at = placesOf(e, around.mapped);
    const { looked, unread } = lookedOn(e, around.mapped, open);
    const blind = blindOn(unread, items);
    const had = byId.get(e.uid)?.subject;
    // A review kept before answers were told apart has them in `shown`.
    const answered = new Set(e.answered?.map((a) => a.uid));
    const before = had?.kind === "edit" && had.mark.content === e.mark.content ? had : null;
    // All it was seen by was said to be its for want of another edit, and its code did not run there: it was no look at this one.
    const wasNot =
      !!before?.guessedOn && before.guessedOn.every((p) => around.notRun?.(e, p.page, p.app));
    const been =
      !!before &&
      ((!wasNot && (before.been === true || before.shown.some((x) => !answered.has(x.uid)))) ||
        (!!before.led && !around.led?.has(e.uid)));
    const guessedOn = seen.length
      ? seen.every((x) => e.byDefault?.includes(x.uid)) &&
        seen.map((x) => ({ page: x.page, ...(x.app ? { app: x.app } : {}) }))
      : been && before?.guessedOn;
    const notes = notesOf(e, around.mapped);
    const ran = seen.length ? null : ranOf(e, around.mapped, around.texts, words);
    const led =
      seen.length || ran?.how === "alone" || ran?.how === "same"
        ? undefined
        : around.led?.get(e.uid);
    const rows = around.mapped.flatMap((f) =>
      f.rowChanges && e.parts.some((p) => p.file === f.path)
        ? [{ file: f.path, counts: f.rowChanges }]
        : [],
    );
    const answers = at.places.length ? [] : around.answers(e.parts);
    const refactoring = refactoringOf(e.parts, around.refactorings ?? []);
    const proof = around.tests?.([...new Set(e.parts.map((p) => p.file))]);
    // Of an edit that was seen since, and of one whose tests still run, nothing is said yet to be impossible.
    const sought = around.sought?.has(e.uid) && !seen.length && !been && proof?.kind !== "running";
    return [
      {
        kind: "edit",
        uid: e.uid,
        label: titleLine(title),
        ...(said?.change ? { change: said.change } : {}),
        detail: editLine({ kind: said?.kind ?? e.name.kind, change: said?.change, ...at, answers }),
        title,
        name: e.name,
        tier: e.tier,
        ...(e.tier === "nothing" && e.nowhere ? { nowhere: e.nowhere } : {}),
        mark: e.mark,
        base: around.base,
        parts: e.parts.map((p) => ({ ...p })),
        places: at.places,
        ...(at.everywhere ? { everywhere: true as const } : {}),
        ...(!seen.length && at.open ? { open: at.open } : {}),
        shown: seen.map(
          (s): EditEvidence => ({
            uid: s.uid,
            content: signatureOf(s),
            ...((held.get(s.uid) ?? 0) > 1 ? { shared: true as const } : {}),
            ...(varies(s) ? { itself: true as const } : {}),
            ...(isElement(s) && (s.on?.length ?? 0) > 1 ? { pages: true as const } : {}),
          }),
        ),
        ...(e.answered?.length ? { answered: e.answered } : {}),
        ...(!seen.length && been ? { been: true as const } : {}),
        ...(checks.length ? { checks } : {}),
        ...(checks.length && !seen.length && ran?.how === "nowhere"
          ? { notReached: true as const }
          : {}),
        ...(proof?.kind === "same" ? { tested: proof.tests } : {}),
        ...(proof?.kind === "differs" ? { testsDiffer: proof.tests } : {}),
        ...(proof?.kind === "unclear" ? { testsUnclear: proof.tests } : {}),
        ...(proof?.kind === "running" ? { testsRunning: true as const } : {}),
        ...(!seen.length && !e.maybe?.length && ran?.how === "same"
          ? { drawn: true as const }
          : {}),
        ...(ran?.how === "alone" ? { alone: ran.at } : {}),
        ...(led ? { led } : {}),
        ...(sought ? { sought: true as const } : {}),
        ...(!seen.length && looked.length ? { looked } : {}),
        ...(!seen.length && unread.length ? { unread } : {}),
        ...(!seen.length && blind.length ? { blind } : {}),
        maybe: [...(e.maybe ?? [])],
        ...(e.byDefault ? { byDefault: e.byDefault } : {}),
        ...(guessedOn ? { guessedOn } : {}),
        ...(e.lines ? { lines: e.lines } : {}),
        ...(notes.length ? { notes } : {}),
        ...(rows.length ? { rows } : {}),
        ...(refactoring ? { refactoring } : {}),
      },
    ];
  });
  return toldApart(subjects);
}

/**
 * Two edits of one page can have the same words near them and nothing else to be told by: the line under the name says which of
 * them it is, in the order of the code.
 */
function toldApart(subjects: EditSubject[]): EditSubject[] {
  const key = (s: EditSubject) => `${s.label}\u241f${s.detail}`;
  const same = new Map<string, EditSubject[]>();
  for (const s of subjects)
    if (s.tier !== "basket") same.set(key(s), [...(same.get(key(s)) ?? []), s]);
  return subjects.map((s) => {
    const alike = same.get(key(s)) ?? [];
    return alike.length < 2 || s.tier === "basket"
      ? s
      : { ...s, detail: alikeLine(s.detail, alike.indexOf(s) + 1, alike.length) };
  });
}

/** What cannot change the app, as the review keeps it: its files, no name — no screen calls it by one. */
function basketOf(e: MapEdit, uid: string, mark: EditMark, base: string): EditSubject {
  const label = [...new Set(e.parts.map((p) => p.file))].join(", ");
  return {
    kind: "edit",
    uid,
    label,
    detail: "",
    title: { text: label },
    name: e.name,
    tier: "basket",
    mark,
    base,
    parts: e.parts.map((p) => ({ ...p })),
    places: [],
    shown: [],
    maybe: [],
  };
}

/**
 * Which edits each difference of the list comes from; [] — none of them explains it. What cannot change the app explains no
 * difference: one tied to nothing else is told as unexplained, not hidden with the tests.
 */
export function editsOfEntries(
  edits: readonly MapEdit[],
  loose: readonly string[],
): Map<string, string[]> {
  const out = new Map<string, string[]>(loose.map((u) => [u, []]));
  // The sure ones first: of several, the first is whom a word on the difference goes to.
  for (const of of [
    (e: MapEdit) => [...(e.shown ?? []), ...sureAnswers(e)],
    (e: MapEdit) => [...(e.maybe ?? []), ...unsureAnswers(e)],
  ])
    for (const e of edits)
      for (const u of of(e))
        out.set(u, [...(out.get(u) ?? []), ...(e.uid && e.tier !== "basket" ? [e.uid] : [])]);
  return out;
}

const sureAnswers = (e: MapEdit) => (e.answered ?? []).flatMap((a) => (a.unsure ? [] : [a.uid]));
const unsureAnswers = (e: MapEdit) => (e.answered ?? []).flatMap((a) => (a.unsure ? [a.uid] : []));

/** An element in both versions, changed in itself: its line says how. */
const LOOKS: ReadonlySet<Entry["kind"]> = new Set(["changed", "resized", "shifted"]);

interface Said {
  title?: EditTitle;
  change?: string;
  /** What the difference itself says the change is of: surer than what the code around looks like. */
  kind?: EditSubject["name"]["kind"];
}

/** An element with no words of its own on the screen is called by its test id or class: no name for a person. */
const WORDLESS = /^Element /;

/**
 * What the screen said of the edit: the number that moved, else a text that became another, else what the server answers or the
 * database keeps, else an element that came or went, else how one changed. `own` — the difference is of this edit alone.
 */
function saidBy(
  seen: readonly Entry[],
  own: (s: Entry) => boolean,
  made: (s: Entry) => EditTitle | undefined,
): Said | null {
  const data = seen.find((s) => s.kind === "data");
  const [value] = data?.kind === "data" ? data.root.values : [];
  if (data?.kind === "data" && data.root.verdict !== "file" && value)
    return {
      title: { text: value.what || data.label },
      change: `${value.base} → ${value.branch}`,
      kind: "number",
    };
  for (const s of seen) {
    const change = describeSubject(s).change;
    if (change) return { title: { was: change.before, text: change.after }, kind: "text" };
  }
  const answer = seen.find((s) => isBackendEntry(s) && s.detail);
  if (answer) return { change: answer.detail, kind: "data" };
  const stored = seen.filter((s) => s.kind === "schema").map((s) => s.label);
  if (stored.length)
    return {
      change: stored.length > 2 ? `${stored[0]} and ${stored.length - 1} more` : stored.join(", "),
    };
  const came = seen.find(
    (s) => (s.kind === "added" || s.kind === "removed") && own(s) && !WORDLESS.test(s.label),
  );
  if (came) return { title: { text: `${came.label} ${came.kind}` } };
  for (const s of seen) {
    const title = made(s);
    if (title) return { title };
  }
  const look = seen.find((s) => LOOKS.has(s.kind) && s.detail);
  return look ? { change: look.detail } : null;
}

/**
 * What came into a reworked element by this edit's lines, or left it: the edit is called by the words a person reads there —
 * of alike elements by those of each, «“USD · EUR” removed». Undefined — it did both or neither, or no words are on it.
 */
function madeIn(s: Entry, lines: EditLines | undefined): EditTitle | undefined {
  if (!lines) return undefined;
  const [own, apart] = [new Set(lines.own), new Set(lines.apart)];
  const units = explainOf(s)
    .flatMap((l) => unitsOf(l, apart))
    .filter((l) => (l.sign === "+" || l.sign === "−") && own.has(lineKey(l)));
  const words = [...new Set(units.flatMap((l) => l.about?.words[0] ?? []))];
  const signs = new Set(units.map((l) => l.sign));
  if (!words.length || signs.size !== 1) return undefined;
  const said = words.length > ALIKE ? [...words.slice(0, ALIKE), "…"] : words;
  return cameOrWent(said.join(" · "), signs.has("+") ? "added" : "removed");
}

/** Of alike elements, the words a name has at most. */
const ALIKE = 3;

/** The pages the edit's files are on, and an address that would show it. */
function placesOf(
  e: MapEdit,
  mapped: readonly MapFile[],
): { places: string[]; everywhere: boolean; open?: string } {
  const own = new Set(e.parts.map((p) => p.file));
  const files = mapped.filter((f) => own.has(f.path));
  const places = [...new Set(files.flatMap((f) => f.routes))].sort();
  const open =
    files.map((f) => ("open" in f.at ? f.at.open : null)).find((a) => !!a) ??
    places.find((r) => !/[:[{*]/.test(r)) ??
    files.flatMap((f) => f.loadedOn)[0];
  return {
    places,
    // Of one file above every page and another on one, the edit shows on that one first.
    everywhere: files.some((f) => f.everywhere) && !files.some((f) => !f.everywhere && f.routes[0]),
    ...(open ? { open } : {}),
  };
}

/**
 * The pages a difference was found on: open in both and compared, though the map may not have them — a sign-in form is no page
 * seen there, and here it is the page the branch changes.
 */
const pagesOfFinds = (items: readonly ReviewItem[]): OpenPage[] =>
  items.flatMap(({ subject: s, gone }) =>
    isEntry(s) && isElement(s) && gone === undefined
      ? [{ app: s.app ?? null, page: pathname(s.page) }]
      : [],
  );

/** A page open in both versions, and the web app that showed it (null — not said: any). */
interface OpenPage {
  app: string | null;
  page: string;
}

/**
 * The pages open in both versions that its files are on, as addresses: where nothing of it came is where it was looked for
 * (`looked`) — but for those the comparison does not read whole, or an edit it cannot tell anywhere (`unread`).
 */
function lookedOn(
  e: MapEdit,
  mapped: readonly MapFile[],
  open: readonly OpenPage[],
): { looked: string[]; unread: string[] } {
  const own = new Set(e.parts.map((p) => p.file));
  const [looked, unread] = [new Set<string>(), new Set<string>()];
  for (const f of mapped) {
    if (!own.has(f.path)) continue;
    const { at } = f;
    if (at.group !== "behind-action" && at.group !== "seen") continue;
    const mine = (p: OpenPage) =>
      showsApp(f.service ?? null, p.app) &&
      (f.everywhere || f.routes.some((r) => matches(r, p.page)));
    // Another edit of the file was seen: of the pages open in its app, those it is on.
    const on =
      at.group === "behind-action"
        ? at.on.map((p) => visitOf(p).page)
        : open.filter(mine).map((p) => p.page);
    const inPart = new Set(at.inPart?.map((p) => visitOf(p).page));
    const masked = at.group === "behind-action" && at.touches === "masked";
    for (const page of on) (masked || inPart.has(page) ? unread : looked).add(page);
  }
  return { looked: [...looked].filter((p) => !unread.has(p)), unread: [...unread] };
}

/** What the comparison reads nothing of on these pages, by the review's lines «compared in part». */
function blindOn(
  pages: readonly string[],
  items: readonly ReviewItem[],
): NonNullable<EditSubject["blind"]> {
  return pages.flatMap((page) => {
    const has = items.flatMap(({ subject: s, gone }) =>
      s.kind === "uncompared" && gone === undefined && pathname(s.page) === page
        ? (s.blind ?? [])
        : [],
    );
    return has.length ? [{ page, has: [...new Set(has)] }] : [];
  });
}

/** The runs of the edit's lines the map warns of: the screen cannot prove them, or other code reads what they took out. */
function notesOf(e: MapEdit, mapped: readonly MapFile[]): NonNullable<EditSubject["notes"]> {
  return mapped.flatMap((f) => {
    const own = e.parts.filter((p) => p.file === f.path);
    if (!own.length) return [];
    const runs = [...(("unshown" in f.at && f.at.unshown) || []), ...(f.beyond ?? [])];
    const meets = (r: { line: number; end: number }) =>
      own.some((p) => r.line <= Math.max(p.end, p.start) && r.end >= p.start);
    const seen = new Set<string>();
    return runs.flatMap((r) => {
      const key = `${r.line}-${r.end}`;
      if (!(r.beyond || r.reads) || !meets(r) || seen.has(key)) return [];
      seen.add(key);
      return [{ ...r, file: f.path }];
    });
  });
}
