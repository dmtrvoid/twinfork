// The branch told as reasons by its own agent: `.twinfork/reasons.json`, committed with the branch like its scenarios
// (Twinfork's own file — never the project's code, a merge takes it back out: twinfork-files.ts). The agent knows why it
// changed each line and has the app running, so it names the reasons and walks the way to each; Twinfork does not believe
// it — every piece of the diff must be in a reason, the steps are validated as scenarios are.
//
//   { "version": 1, "reasons": [ { "name": "…", "what": "…", "where": "…",
//       "code": [ { "file": "src/a.ts", "lines": "12-30", "role": "main" }, … ],
//       "decisions": [ { "what": "…", "code": [ { "file": "src/a.ts", "lines": "14" } ] } ],  ← settled without the person; a part's too
//       "scenario": { "start": "/", "steps": [ … ], "look": { … }, "note": "…" },
//       "parts": [ { "name": "…", "what": "…", "code": [ … ], "look": { … } },              ← on the reason's screen
//                  { "name": "…", "code": [ … ], "scenario": { "start": "/", … } } ] } ] }  ← on a screen of its own
//
// Beside `reasons`, for the whole branch — which element of base is which of the branch, where the pages do not say it:
//       "same": [ { "base": { "role": "heading", "text": "By category" }, "branch": { "role": "heading", "text": "Categories" } } ]
//
// What no scenario can show has `cannot` in place of `scenario` (cannot.ts), a reason's or a part's:
//       "cannot": { "why": "clock", "before": "…", "after": "…", "test": "due.test.ts › at midnight" }
// A reason is shown or read, never both: one told as both is parted as it is read (`parted`).
//
// A new feature is one reason with parts: the person takes it whole as a first version, or part by part. Its own `code`
// is then what no part owns (a shared type), optional.
//
// `lines` are the branch's line numbers — "26", "12-30" or a list "1,25-26,49"; a removal is named by the line it stood
// before.
import { z } from "zod";
import type { Anchor } from "../compare/anchor.js";
import { SCREEN_SAID } from "../compare/lone.js";
import { commandsOf } from "../compare/steps.js";
import { parseAnchor, parseScenario } from "../scenarios/format.js";
import { formFault, jsonLine, OWN_WORDS, unreadable } from "../text/form-words.js";
import { type Cannot, readCannot } from "./cannot.js";
import { spanOf } from "./span.js";
import type {
  Decision,
  ElementPair,
  Fragment,
  Named,
  Reason,
  ReasonPart,
  ReasonScenario,
  ReasonsFile,
} from "./types.js";

const RANGE = /^(\d+)(?:-(\d+))?$/;
/** Lines as an agent writes them: one, a range, or several of both («3,6», «1-3,59-68»). */
const LINES = /^\s*\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*\s*$/;

const CodeSchema = z.object({
  file: z.string().min(1),
  lines: z
    .union([
      z.string().regex(LINES, "lines: “26”, “12-30” or a list “1,25-26,49”"),
      z.number().int(),
    ])
    .optional(),
  role: z.enum(["main", "supporting", "test"]).default("main"),
});
const ScenarioSchema = z.object({
  start: z.string(),
  steps: z.array(z.unknown()),
  look: z.record(z.string(), z.unknown()).optional(),
  note: z.string().optional(),
  // Read by itself (`scenarioOf`): a wrong word takes no steps with it.
  screen: z.unknown().optional(),
  signedOut: z.unknown().optional(),
  log: z.unknown().optional(),
});
/**
 * Read one by one (`decisionsOf`): a wrong one is said, and takes neither the others nor the telling with it. A place that cannot
 * be read takes only itself: the person needs the words.
 */
const DecisionSchema = z.object({
  what: z.string({ error: "say what was decided" }).trim().min(1),
});
const DecisionCode = z.array(CodeSchema).default([]);
const PartSchema = z.object({
  name: z.string().min(1),
  what: z.string().default(""),
  code: z.array(CodeSchema).min(1, "name at least one place of the code"),
  decisions: z.unknown().optional(),
  look: z.record(z.string(), z.unknown()).optional(),
  scenario: ScenarioSchema.optional(),
  cannot: z.unknown().optional(),
});
const ReasonSchema = z
  .object({
    name: z.string().min(1),
    what: z.string().default(""),
    where: z.string().default(""),
    code: z.array(CodeSchema).default([]),
    decisions: z.unknown().optional(),
    scenario: ScenarioSchema.optional(),
    cannot: z.unknown().optional(),
    parts: z.array(PartSchema).optional(),
  })
  .refine((r) => r.code.length > 0 || (r.parts?.length ?? 0) > 0, {
    path: ["code"],
    message: "name at least one place of the code",
  });
/** The reasons are read one by one (`reasonsOf`): a wrong one is said, and takes only itself with it. */
const AgentSchema = z.object({
  version: z.literal(1),
  reasons: z.array(z.unknown()).min(1),
  same: z.unknown().optional(),
});

type Code = z.infer<typeof CodeSchema>;
type ToldReason = z.infer<typeof ReasonSchema>;
type ToldPart = z.infer<typeof PartSchema>;

export type AgentReasons =
  | {
      ok: true;
      file: ReasonsFile;
      errors: string[];
      /** «Reason → part», each part no way leads to: no steps, no place on its reason's screen, no word that it cannot be shown. */
      unled: string[];
    }
  | { ok: false; error: string };

/** The ranges a code place names, inclusive; null — the whole file. */
function rangesOf(lines: string | number | undefined): [number, number][] | null {
  if (lines === undefined) return null;
  return String(lines)
    .replace(/\s+/g, "")
    .split(",")
    .map((part) => {
      const m = RANGE.exec(part);
      const a = Number(m?.[1]);
      return [a, Number(m?.[2] ?? a)] as [number, number];
    });
}

/** The pairs of a right form; a wrong one is said, and takes only itself with it. */
function pairsOf(told: unknown, errors: string[]): ElementPair[] {
  if (told === undefined || told === null) return [];
  if (!Array.isArray(told)) {
    errors.push("`same`: a list of pairs is needed");
    return [];
  }
  return (told as unknown[]).flatMap((one, k) => {
    const { base, branch } = (one ?? {}) as { base?: unknown; branch?: unknown };
    const [was, now] = [parseAnchor(base), parseAnchor(branch)];
    if (was.ok && now.ok) return [{ base: was.anchor, branch: now.anchor }];
    if (!was.ok) errors.push(`Pair ${k + 1} of \`same\` is not taken — base: ${was.error}`);
    if (!now.ok) errors.push(`Pair ${k + 1} of \`same\` is not taken — branch: ${now.error}`);
    return [];
  });
}

/** A piece lies in a place: the same file, its branch lines (or, for a removal, where it stood) inside the range. */
function covers(place: { file: string; lines?: string | number }, f: Fragment): boolean {
  if (place.file !== f.file) return false;
  const ranges = rangesOf(place.lines);
  // A piece with no lines is the file's: whatever lines the place says.
  if (!ranges || spanOf(f).is === "file") return true;
  const [from, to] = [f.start, Math.max(f.end, f.start)];
  return ranges.some(([a, b]) => from <= b && to >= a);
}

/**
 * The lines of `f` that `code` answers for: those it names, and those no place of the file names (`every`) — a change nobody
 * told of opens again whatever stands beside it. Null — all of them.
 */
function ownLines(
  f: Fragment,
  code: readonly Code[],
  every: readonly Code[],
): [number, number][] | null {
  const names = (places: readonly Code[]) => {
    const ranges = places.filter((p) => p.file === f.file).map((p) => rangesOf(p.lines));
    return (n: number) => ranges.some((r) => !r || r.some(([a, b]) => n >= a && n <= b));
  };
  const [mine, told] = [names(code), names(every)];
  const out: [number, number][] = [];
  for (let n = f.start; n <= f.end; n++) {
    if (!mine(n) && told(n)) continue;
    const last = out.at(-1);
    if (last?.[1] === n - 1) last[1] = n;
    else out.push([n, n]);
  }
  const whole = f.end < f.start || (out[0]?.[0] === f.start && out[0]?.[1] === f.end);
  return whole ? null : out;
}

/**
 * The reasons of a right form, each with its number in the file, and the others said in words; `first` — the fault of the
 * first of them by its place. One of a wrong form that the last round had word for word (`old`) was said then: it is left out.
 */
function reasonsOf(told: readonly unknown[], old: ReturnType<typeof toldBefore>) {
  const read: { r: ToldReason; i: number }[] = [];
  const left: string[] = [];
  let first = "";
  for (const [i, one] of told.entries()) {
    const parsed = ReasonSchema.safeParse(one, OWN_WORDS);
    if (parsed.success) {
      read.push({ r: parsed.data, i });
      continue;
    }
    if (old(one, () => true)) continue;
    const [issue] = parsed.error.issues;
    const name = (one as { name?: unknown } | null)?.name;
    const said = typeof name === "string" && name ? ` «${name}»` : "";
    left.push(`Reason ${i + 1}${said} is not taken — ${formFault(issue)}`);
    first ||= `.twinfork/reasons.json, ${formFault(issue, ["reasons", i])}`;
  }
  return { read, left, first };
}

/** A part as the review takes it; `said` — how its faults name it, by its place in the file; `id` — what its scenario is named by. */
interface TakenPart {
  p: ToldPart;
  said: string;
  id: string;
  cannot?: Cannot | undefined;
}
interface Taken {
  r: ToldReason;
  said: string;
  id: string;
  cannot?: Cannot | undefined;
  parts: TakenPart[];
  /** The name of the reason it was told in, of a part that stands as its own. */
  of?: string;
}

/** The word «cannot be shown» of a reason or a part. A wrong one, or one its own telling speaks `against`, is said and not taken. */
function wordOf(
  { cannot }: { cannot?: unknown },
  against: string | false | undefined,
  wrong: (why: string) => void,
): Cannot | undefined {
  if (cannot === undefined || cannot === null) return undefined;
  const read = readCannot(cannot);
  if (against) wrong(`\`cannot\` is not taken — ${against}`);
  else if (read.ok) return read.cannot;
  else wrong(read.error);
  return undefined;
}

/**
 * The reasons, each either shown or read: a part that cannot be shown leaves the reason it is told in and stands last, a reason of
 * its own, so the others keep their numbers. So does a part with no steps when the reason has none and another part has: nobody
 * said where it is. By the telling alone — what Twinfork finds comes later, and the numbers would jump.
 */
function parted(read: readonly { r: ToldReason; i: number }[], errors: string[]): Taken[] {
  const left: Taken[] = [];
  const kept = read.map(({ r, i }): Taken => {
    const id = `reason-${i + 1}`;
    const said = `Reason ${i + 1} «${r.name}»`;
    const led = !!r.parts?.some((p) => p.scenario);
    const own = wordOf(
      r,
      (r.scenario || led) &&
        "it has steps that show it: what cannot be shown is a reason of its own",
      (why) => errors.push(`${said}: ${why}`),
    );
    const parts = (r.parts ?? []).map((p, j): TakenPart => {
      const part = `${said}, part ${j + 1} «${p.name}»`;
      const seen = p.scenario || (r.scenario && p.look);
      const against = own
        ? "the reason has one for all of it"
        : seen && "it has a place where it is seen";
      const cannot = wordOf(p, against, (why) => errors.push(`${part}: ${why}`));
      return { p, said: part, id: `${id}-part-${j + 1}`, cannot };
    });
    const leaves = ({ p, cannot }: TakenPart) => !!cannot || (!r.scenario && led && !p.scenario);
    const stay = parts.filter((x) => !leaves(x));
    const [first, ...rest] = parts.filter(leaves);
    const whole = { r, said, id, cannot: own, parts };
    if (!first) return whole;
    if (!stay.length && r.scenario && !r.code.length) {
      errors.push(`${said}: its steps show none of its code — every part of it has \`cannot\``);
      return whole;
    }
    const leave = ({ p, said, id, cannot }: TakenPart) => {
      const { name, what, code, decisions } = p;
      left.push({
        r: { name, what, where: "", code, decisions },
        said,
        id,
        cannot,
        parts: [],
        of: whole.r.name,
      });
    };
    // Nothing of it is shown: its first part stays, and keeps the reason's place in the list.
    const none = !stay.length && !r.scenario;
    for (const part of none ? rest : [first, ...rest]) leave(part);
    return none ? { ...whole, cannot: first.cannot, parts: [first] } : { ...whole, parts: stay };
  });
  return [...kept, ...left];
}

/**
 * Whether a reason was told in the round merged before this one: a branch that goes on after its merge has the file it was merged
 * with, and the agent writes the new reasons under the old. `before` — that file, as the base has it. The same word for word — last
 * round's, whatever stands on its lines now; the same change by its name and words, touched up otherwise (other lines, a decision
 * without its place) — only when none of its lines is changed in this round (`touches`).
 */
function toldBefore(before: string | null) {
  let reasons: unknown;
  try {
    reasons = (JSON.parse(before ?? "{}") as { reasons?: unknown } | null)?.reasons;
  } catch {
    // The base's file does not read: it told nothing.
  }
  const had = Array.isArray(reasons) ? (reasons as unknown[]) : [];
  const words = (one: unknown): string => {
    const { name, what } = (one ?? {}) as { name?: unknown; what?: unknown };
    return JSON.stringify([name, what ?? ""]);
  };
  const whole = new Set(had.map((r) => JSON.stringify(r)));
  const named = new Set(had.map(words));
  return (one: unknown, touches: () => boolean): boolean =>
    whole.has(JSON.stringify(one)) || (named.has(words(one)) && !touches());
}

/**
 * The agent's file against the pieces of the diff. A reason of a wrong form is left out and named (`errors`), the others are
 * read; none of a right form — the file is not taken. A reason whose scenario fails validation keeps its pieces and loses
 * only the scenario, with the error said (`errors`): one wrong anchor is no reason to throw the whole telling away.
 * `before` — the same file as the base has it: what it told already is left out (`toldBefore`), and none left is no telling yet.
 */
export function readAgentReasons(
  text: string,
  fragments: readonly Fragment[],
  at: { branch: string; base: string; head: string },
  before: string | null = null,
): AgentReasons {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return {
      ok: false,
      error: unreadable(".twinfork/reasons.json", "JSON", jsonLine(text, e)),
    };
  }
  const parsed = AgentSchema.safeParse(json, OWN_WORDS);
  if (!parsed.success)
    return { ok: false, error: `.twinfork/reasons.json, ${formFault(parsed.error.issues[0])}` };
  const old = toldBefore(before);
  const { read: all, left, first } = reasonsOf(parsed.data.reasons, old);
  if (!all.length && first) return { ok: false, error: first };
  const read = all.filter(
    ({ r, i }) =>
      !old(parsed.data.reasons[i], () =>
        [...r.code, ...(r.parts ?? []).flatMap((p) => p.code)].some((place) =>
          fragments.some((f) => covers(place, f)),
        ),
      ),
  );
  const errors = [...left];
  const everyPlace = read.flatMap(({ r }) => [
    ...r.code,
    ...(r.parts ?? []).flatMap((p) => p.code),
  ]);
  const piecesOf = (code: readonly Code[], every: readonly Code[] = everyPlace): Named[] => {
    const pieces = new Map<string, Named>();
    for (const place of code)
      for (const f of fragments)
        if (covers(place, f) && !pieces.has(f.id)) {
          const lines = ownLines(f, code, every);
          pieces.set(f.id, { id: f.id, role: place.role, ...(lines ? { lines } : {}) });
        }
    return [...pieces.values()];
  };
  const decisionsOf = (told: unknown, said: string): { decisions?: Decision[] } => {
    if (told === undefined || told === null) return {};
    if (!Array.isArray(told)) {
      errors.push(`${said}, decisions: a list is needed`);
      return {};
    }
    const out: Decision[] = [];
    for (const [k, one] of (told as unknown[]).entries()) {
      const wrong = (why: string) => errors.push(`${said}, decision ${k + 1}: ${why}`);
      const read = DecisionSchema.safeParse(one, OWN_WORDS);
      if (!read.success) {
        // A message of the schema's own is the whole line, as `what` has it; else what stands here is not a decision.
        wrong(read.error.issues[0]?.message || formFault(read.error.issues[0]));
        continue;
      }
      const { what } = read.data;
      if (out.some((d) => d.what === what)) {
        wrong("it is named twice");
        continue;
      }
      const places = DecisionCode.safeParse((one as { code?: unknown }).code, OWN_WORDS);
      if (!places.success) {
        const fault = formFault(places.error.issues[0], ["code"]);
        wrong(`its code cannot be read, it is shown without a place: ${fault}`);
      }
      const code = places.data ?? [];
      // Its lines and no others: what nobody told of beside them is no part of the decision.
      const fragments = piecesOf(
        code,
        code.map(({ file, role }) => ({ file, role })),
      );
      if (code.length && !fragments.length)
        wrong("its code is on no changed line of the branch, it is shown without a place");
      out.push({ what, fragments });
    }
    return out.length ? { decisions: out } : {};
  };
  const scenarioOf = (
    s: z.infer<typeof ScenarioSchema> | undefined,
    name: string,
    said: string,
  ): ReasonScenario | undefined => {
    if (!s) return undefined;
    const checked = parseScenario({ ...s, name, source: "agent" }, {}, true);
    if (!checked.ok) {
      errors.push(`${said}, scenario: ${checked.error}`);
      return undefined;
    }
    // The place is what the versions are compared at after the command: with none, any run of it would pass for a change shown.
    if (!s.look && commandsOf(checked.scenario.steps).length) {
      errors.push(
        `${said}, scenario: a command needs \`look\`, the place where the versions differ after it — the scenario is not taken`,
      );
      return undefined;
    }
    const screen = SCREEN_SAID.find((x) => x === s.screen);
    if (s.screen !== undefined && !screen)
      errors.push(`${said}, scenario: \`screen\` is "new" or "changed" — read as not said`);
    if (s.signedOut !== undefined && typeof s.signedOut !== "boolean")
      errors.push(`${said}, scenario: \`signedOut\` is true or false — read as not said`);
    const log = typeof s.log === "string" ? s.log.trim() : "";
    if (s.log !== undefined && !log)
      errors.push(
        `${said}, scenario: \`log\` — words of the line the service writes — read as not said`,
      );
    return {
      start: checked.scenario.start,
      steps: checked.scenario.steps,
      ...(screen ? { screen } : {}),
      ...(s.signedOut === true ? { signedOut: true as const } : {}),
      ...(s.look ? { look: s.look as Anchor } : {}),
      ...(log ? { log } : {}),
      ...(s.note ? { note: s.note } : {}),
    };
  };
  const unled: string[] = [];
  const reasons = parted(read, errors).map(({ r, said, id, cannot, parts: told, of }): Reason => {
    const scenario = scenarioOf(r.scenario, id, said);
    const parts = told.map(({ p, said, id }): ReasonPart => {
      const own = scenarioOf(p.scenario, id, said);
      return {
        name: p.name,
        what: p.what,
        fragments: piecesOf(p.code),
        ...decisionsOf(p.decisions, said),
        ...(p.look ? { look: p.look as Anchor } : {}),
        ...(own ? { scenario: own } : {}),
      };
    });
    if (of && !cannot) unled.push(`${of} → ${r.name}`);
    for (const p of cannot ? [] : parts)
      if (!p.scenario && !(scenario && p.look && parseAnchor(p.look).ok))
        unled.push(`${r.name} → ${p.name}`);
    return {
      name: r.name,
      what: r.what,
      where: r.where,
      // The reason is all its pieces: its own first, then each part's not yet named.
      fragments: piecesOf([...r.code, ...told.flatMap(({ p }) => p.code)]),
      ...decisionsOf(r.decisions, said),
      ...(scenario ? { scenario } : {}),
      ...(cannot ? { cannot } : {}),
      ...(parts.length ? { parts } : {}),
    };
  });
  const same = pairsOf(parsed.data.same, errors);
  return {
    ok: true,
    file: {
      version: 1,
      ...at,
      by: { who: "agent" },
      fragments: [...fragments],
      reasons,
      ...(same.length ? { same } : {}),
      ...(errors.length ? { errors } : {}),
    },
    errors,
    unled,
  };
}
