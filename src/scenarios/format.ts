// The file `.twinfork/scenarios/<name>.json`: where the core starts, the steps to play in both
// versions and the places where a change was noticed. One format for every source — the
// person's recording and the agent's hand-written file. The core does not know which it got.
// Steps and anchors are exactly src/compare/steps.ts and anchor.ts; an agent writes anchors by
// hand, so the validation says which step and which field is wrong, in words.
import { z } from "zod";
import type { Anchor } from "../compare/anchor.js";
import {
  ALL_ANSWERS,
  ANSWER_STATES,
  dateShift,
  EDIT_KEYS,
  isKeeperStep,
  isPageKey,
  isStepKey,
  STEP_KEYS,
  STEP_KINDS,
  type Step,
} from "../compare/steps.js";
import { kindWords, OWN_WORDS } from "../text/form-words.js";
import { NAME_MAX, NAME_RE } from "./names.js";

export { defaultName, slugOf, validName } from "./names.js";

/** Ctrl, ⌘, Alt held with a key (`Modifiers`). */
const HELD = {
  ctrl: z.literal(true).optional(),
  meta: z.literal(true).optional(),
  alt: z.literal(true).optional(),
};

export type ScenarioSource = "person" | "agent";

/** A row of the scenario list: enough to show it and to know if it can be played. */
export interface ScenarioInfo {
  name: string;
  source: ScenarioSource;
  start: string;
  /** Number of steps. */
  steps: number;
  /** The file could not be read or did not pass validation. */
  error?: string;
}

export interface ScenarioFile {
  version: 1;
  name: string;
  /** Start path + search; login comes from config.yml, never from the file. */
  start: string;
  steps: Step[];
  /** Where a change was noticed: after which step (0-based index), which element. */
  marks?: Array<{ after: number; target: Anchor; note?: string }>;
  source: ScenarioSource;
}

/** A case is a few rows, not a seed. */
const DATA_ROWS_MAX = 100;

const ANCHOR_FIELDS = ["testid", "id", "name", "text", "tag", "role"] as const;
const text = z.string().min(1, "cannot be empty");

/** The step types a file may hold: every kind the engine has (STEP_KINDS). */
const STEP_TYPES: string[] = Object.keys(STEP_KINDS);

const AnchorSchema: z.ZodType<Anchor> = z
  .object({
    testid: text.optional(),
    id: text.optional(),
    name: text.optional(),
    tag: text.optional(),
    role: text.optional(),
    text: text.optional(),
    data: z.record(z.string(), z.string()).optional(),
    get within() {
      return AnchorSchema.optional();
    },
    nth: z.number().int("must be an integer").min(0, "cannot be below 0").optional(),
  })
  .refine((a) => ANCHOR_FIELDS.some((f) => a[f] !== undefined), {
    message: `empty anchor: needs at least one of ${ANCHOR_FIELDS.join(", ")}`,
  });

/** An anchor written by hand, outside a step: the element a reason or a part is looked at. */
export function parseAnchor(
  raw: unknown,
): { ok: true; anchor: Anchor } | { ok: false; error: string } {
  const read = AnchorSchema.safeParse(raw, OWN_WORDS);
  if (read.success) return { ok: true, anchor: read.data };
  const issue = read.error.issues[0];
  const field = issue?.path.join(".");
  return {
    ok: false,
    error: `${field ? `field “${field}”: ` : ""}${issue ? issue.message || wording(issue) : "not an element"}`,
  };
}

const share = z.number().min(0, "a share from 0 to 1").max(1, "a share from 0 to 1");
const PointSchema = z.object({ x: share, y: share });
const startPath = z.string().refine((p) => p.startsWith("/") && !p.startsWith("//"), {
  message: "the path starts with “/”, e.g. /projects",
});

/** What a `data` step says, for the file and for the keeper's route alike. */
const DATA_STEP = {
  table: z
    .string()
    .regex(/^[^.\s"]+(\.[^.\s"]+)?$/, "the name of one table, e.g. expenses or billing.invoices"),
  rows: z
    .array(
      z.record(z.string().min(1), z.unknown()).refine((r) => Object.keys(r).length > 0, {
        message: "a row needs at least one column",
      }),
    )
    .min(1, "at least one row")
    .max(DATA_ROWS_MAX, `at most ${DATA_ROWS_MAX} rows`),
};
export const DataStepSchema = z.object(DATA_STEP);

/** One line, whole before the person who allows it: nothing hides behind a line break or a character nobody sees. */
const line = z
  .string()
  .trim()
  .min(1, "cannot be empty")
  .max(300, "at most 300 characters")
  .regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u, "one line of plain text");
/** What a `command` step runs, for the file and for the keeper's routes alike. */
const COMMAND = {
  run: line,
  cwd: line
    .refine((d) => !d.startsWith("/") && !d.split(/[\\/]/).includes(".."), {
      message: "a folder of the repository, from its root, e.g. apps/api",
    })
    .optional(),
};
export const CommandSchema = z.object(COMMAND);

/** The methods a page can send: a browser refuses CONNECT and TRACE. */
const REQUEST_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
/** Twinfork's own addresses and headers on a version's origin (src/compare/protocol.ts): no request of the app's. */
const OWN_ADDRESS = "/__twinfork/";
const OWN_HEADER = "x-twinfork-";
/** The Fetch standard's forbidden request headers: a browser drops them without a word, and the step would not be what it says. */
const BROWSER_HEADER =
  /^(accept-charset|accept-encoding|access-control-request-.*|connection|content-length|cookie2?|date|dnt|expect|host|keep-alive|origin|proxy-.*|referer|sec-.*|set-cookie|te|trailer|transfer-encoding|upgrade|via)$/i;
const HEADER_NAME = /^[\w!#$%&'*+.^`|~-]+$/;
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;

/**
 * The address of the app a browser on a version's origin goes to by `path`; null — another one's. Read as the browser reads
 * it: «//host», «/\host» and a slash behind a dropped tab lead to a host.
 */
function pathInApp(path: string): string | null {
  const origin = "http://version";
  if (!path.startsWith("/") || !URL.canParse(path, origin)) return null;
  const url = new URL(path, origin);
  return url.origin === origin ? url.pathname : null;
}

/** Why a header of a request step cannot be sent; null — it can. */
function headerFault([name, value]: [string, string]): string | null {
  if (!HEADER_NAME.test(name) || !HEADER_VALUE.test(value))
    return `“${name}” is not a header a request can carry`;
  if (name.toLowerCase().startsWith(OWN_HEADER)) return `“${name}” is Twinfork's own`;
  if (BROWSER_HEADER.test(name))
    return `“${name}” is set by the browser, not by a step — the request goes with the session of the person on screen`;
  return null;
}

/** A request to the version's own server, past the page (src/agent/performer.ts sends it). */
const RequestStepSchema = z
  .object({
    type: z.literal("request"),
    method: z
      .string()
      .refine((m) => REQUEST_METHODS.includes(m.toUpperCase()), {
        message: `method — one of ${REQUEST_METHODS.join(", ")}`,
      })
      .optional(),
    path: z
      .string()
      .refine((p) => pathInApp(p) !== null, {
        message:
          "a path of the app itself starting with “/”, e.g. /api/projects — a request goes to its own version only, never to another address",
      })
      .refine((p) => !pathInApp(p)?.startsWith(OWN_ADDRESS), {
        message: `an address of the app — ${OWN_ADDRESS} is Twinfork's own`,
      }),
    headers: z
      .record(z.string(), z.string())
      .superRefine((headers, ctx) => {
        for (const header of Object.entries(headers)) {
          const message = headerFault(header);
          if (message) ctx.addIssue({ code: "custom", message });
        }
      })
      .optional(),
    body: z.unknown().optional(),
  })
  .refine((r) => r.body === undefined || !/^(get|head)$/i.test(r.method ?? "GET"), {
    message: "a GET or HEAD request has no body",
    path: ["body"],
  });

const StepSchema: z.ZodType<Step> = z.discriminatedUnion(
  "type",
  [
    z.object({ type: z.literal("goto"), path: startPath }),
    z.object({
      type: z.literal("click"),
      target: AnchorSchema,
      at: PointSchema.optional(),
      count: z.number().int().min(2).max(3).optional(),
    }),
    z.object({ type: z.literal("hover"), target: AnchorSchema, at: PointSchema.optional() }),
    z.object({
      type: z.literal("input"),
      target: AnchorSchema,
      value: z.string(),
      typed: z.string().optional(),
      enter: z.literal(true).optional(),
      enterDid: z
        .union([z.object({ click: AnchorSchema }), z.literal("submit"), z.literal("keys")])
        .optional(),
      secret: z.literal(true).optional(),
      picked: z.array(z.string()).optional(),
    }),
    z.object({
      type: z.literal("scroll"),
      target: AnchorSchema.nullable(),
      offset: z.number(),
    }),
    z
      .object({
        type: z.literal("wait"),
        target: AnchorSchema.optional(),
        ms: z.number().min(0, "cannot be below 0").optional(),
      })
      .refine((w) => w.target !== undefined || w.ms !== undefined, {
        message: "a wait without target or ms waits for nothing: set target or ms",
      }),
    z
      .object({
        type: z.literal("key"),
        key: z.string(),
        target: AnchorSchema.optional(),
        shift: z.literal(true).optional(),
        ...HELD,
      })
      .refine((k) => isStepKey(k.key) || isPageKey(k), {
        message: `key — one of ${STEP_KEYS.join(", ")}, Enter, Backspace, Delete or one character`,
        path: ["key"],
      }),
    z.object({
      type: z.literal("keys"),
      target: AnchorSchema,
      keys: z.array(
        z.union([
          z.object({ text: z.string().min(1, "text typed: at least one character") }),
          z.object({
            key: z.enum(EDIT_KEYS, { error: `key — one of ${EDIT_KEYS.join(", ")}` }),
            shift: z.literal(true).optional(),
          }),
          z.object({
            chord: z.string().length(1, "chord — one character held with Ctrl or ⌘"),
            shift: z.literal(true).optional(),
            ...HELD,
          }),
        ]),
      ),
    }),
    z.object({
      type: z.literal("drag"),
      target: AnchorSchema,
      at: PointSchema.optional(),
      to: AnchorSchema,
      toAt: PointSchema.optional(),
      // px from the press, not shares.
      way: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
    }),
    // An API answer set alike in both versions (src/proxy/answers.ts).
    z
      .object({
        type: z.literal("answer"),
        method: z
          .string()
          .regex(/^[A-Za-z]+$/, "an HTTP method, e.g. GET or POST")
          .optional(),
        path: z.string().refine((p) => p === ALL_ANSWERS || startPath.safeParse(p).success, {
          message: `a path template starting with “/”, e.g. /api/projects/:id — or “${ALL_ANSWERS}”`,
        }),
        state: z.enum([...ANSWER_STATES, "real"], {
          error: `state — ${ANSWER_STATES.join(", ")} or real`,
        }),
      })
      .refine((a) => a.path !== ALL_ANSWERS || a.state === "real", {
        message: `the path “${ALL_ANSWERS}” only lifts every rule: its state is real`,
      }),
    // Rows put alike into both versions' own databases (src/db/rows.ts).
    z.object({ type: z.literal("data"), ...DATA_STEP }),
    // The clock of the pages opened next, alike in both versions (src/agent/clock.ts).
    z.object({
      type: z.literal("date"),
      date: z.string().refine((d) => d === "real" || dateShift(d, Date.now()) !== null, {
        message: "a day “2026-03-01” or a minute of it “2026-03-01T23:55”",
      }),
    }),
    z.object({ type: z.literal("command"), ...COMMAND, when: line }),
    RequestStepSchema,
  ],
  { error: `unknown step type: use ${STEP_TYPES.join(", ")}` },
);

/** Steps a page feels only once it is opened after them, and why. */
const NEEDS_GOTO = {
  date: "a page takes the date as it is opened",
  command: "a page shows what the command did once it is opened again",
};

const ScenarioSchema = z.object({
  version: z.literal(1, { error: "format version is 1" }).optional(),
  name: z.string().optional(),
  start: startPath,
  steps: z.array(StepSchema).superRefine((steps, ctx) => {
    // A page that is open keeps the clock it was opened with: a date nothing opens a page after would show nothing.
    // Nor does it show what a command wrote until it is opened anew.
    for (const [i, s] of steps.entries())
      if (s.type in NEEDS_GOTO && steps.slice(i + 1).find((x) => !isKeeperStep(x))?.type !== "goto")
        ctx.addIssue({
          code: "custom",
          path: [i],
          message: `add a goto after it: ${NEEDS_GOTO[s.type as keyof typeof NEEDS_GOTO]}`,
        });
  }),
  marks: z
    .array(
      z.object({
        after: z.number().int().min(0),
        target: AnchorSchema,
        note: z.string().optional(),
      }),
    )
    .optional(),
  source: z.enum(["person", "agent"], { error: "source: person or agent" }).optional(),
});

/** «Step 3 (click), field “target.testid”: …» from a zod issue path. */
function where(path: PropertyKey[], root: unknown): string {
  const [head, index, ...rest] = path;
  const field = rest.length ? `field “${rest.join(".")}”` : "";
  if (head === "steps" && typeof index === "number") {
    const step = (root as { steps?: unknown[] })?.steps?.[index];
    const type = (step as { type?: unknown } | undefined)?.type;
    const kind = typeof type === "string" && STEP_TYPES.includes(type) ? ` (${type})` : "";
    return [`Step ${index + 1}${kind}`, field].filter(Boolean).join(", ");
  }
  if (head === "marks" && typeof index === "number") {
    return [`Mark ${index + 1}`, field].filter(Boolean).join(", ");
  }
  return path.length ? `Field “${path.join(".")}”` : "File";
}

const TYPE_WORD: Record<string, string> = {
  string: "string",
  number: "number",
  int: "integer",
  boolean: "true/false",
  array: "list",
  object: "object",
  null: "null",
};
const typeWord = (t: string) => TYPE_WORD[t] ?? t;

/** What a value of a JSON file is, by the names `typeWord` takes; `undefined` — the field is not there. */
const kindOf = (value: unknown): string =>
  value === null ? "null" : Array.isArray(value) ? "array" : typeof value;

/** The words of an issue of a parse with `OWN_WORDS`: a message it has is the schema's own. */
function wording(issue: z.core.$ZodIssue): string {
  if (issue.code === "invalid_type") {
    const got = kindOf(issue.input);
    return got === "undefined"
      ? "missing field"
      : `expected: ${typeWord(issue.expected)}, got: ${typeWord(got)}`;
  }
  if (issue.code === "unrecognized_keys") return `unknown fields: ${issue.keys.join(", ")}`;
  return issue.message || kindWords(issue);
}

export type ParseResult = { ok: true; scenario: ScenarioFile } | { ok: false; error: string };

/**
 * Validate a scenario file. `defaults` fills what a hand-written file may leave out: the name
 * (the file name) and the source (the folder it lies in) — the store always says both. `told` — the steps are a reason's: only
 * there may a command stand, for only the card of a change asks the person before it runs.
 */
export function parseScenario(
  json: unknown,
  defaults: { name?: string; source?: ScenarioSource } = {},
  told = false,
): ParseResult {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return { ok: false, error: "The file must be a JSON object: { start, steps, … }" };
  }
  const parsed = ScenarioSchema.safeParse(json, OWN_WORDS);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (!issue) return { ok: false, error: "The file failed validation" };
    return { ok: false, error: `${where(issue.path, json)}: ${wording(issue)}` };
  }
  const d = parsed.data;
  const command = told ? -1 : d.steps.findIndex((s) => s.type === "command");
  if (command >= 0)
    return {
      ok: false,
      error: `Step ${command + 1} (command): a command stands in the \`scenario\` of a reason in .twinfork/reasons.json — the card of that change asks the person before it runs`,
    };
  const name = d.name ?? defaults.name;
  if (!name) return { ok: false, error: "Field “name”: missing field" };
  if (name.length > NAME_MAX || !NAME_RE.test(name)) {
    return {
      ok: false,
      error: `Field “name”: “${name}” is not a valid file name — letters, digits, “-”, “_”, “.”, up to ${NAME_MAX} characters`,
    };
  }
  const bad = d.marks?.find((m) => m.after >= d.steps.length);
  if (bad) {
    return {
      ok: false,
      error: `Mark after step ${bad.after}: the scenario has ${d.steps.length} steps, counting from 0`,
    };
  }
  const scenario: ScenarioFile = {
    version: 1,
    name,
    start: d.start,
    steps: d.steps,
    ...(d.marks?.length ? { marks: d.marks } : {}),
    source: d.source ?? defaults.source ?? "agent",
  };
  return { ok: true, scenario };
}

/** The file as it is written to disk: stable key order, readable. */
export const serialize = (s: ScenarioFile): string => `${JSON.stringify(s, null, 2)}\n`;
