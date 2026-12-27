// Reading a review file that came from outside: the branch (written by the agent's CLI and by
// the keeper) or the draft. Strict about what the logic stands on — version, rounds, message
// types and `re` — and lenient about the subject: it is stored as the list gave it, only its
// identity is checked, so a newer list can add fields without breaking an older review.
import { z } from "zod";
import { isElementKind } from "../compare/one-change.js";
import { fromV1, type ReviewFileV1 } from "./migrate.js";
import { REVIEW_VERSION, type ReviewFile, type Unreadable } from "./types.js";

const str = z.string({ error: "a string required" });
const num = z.number({ error: "a number required" });

/**
 * A task is the person's own word imported from a file (Drawbridge, Agentation), not a list
 * entry the screen rebuilds — what it is read by (the page, the element, the tool) is checked too.
 */
const TaskSubjectSchema = z.looseObject({
  detail: str,
  source: z.enum(["drawbridge", "agentation"], {
    error: "source must be drawbridge or agentation",
  }),
  sourceId: str,
  page: z.looseObject({ app: str.nullable(), path: str }),
  target: z.looseObject({ css: str.nullable(), label: str }),
  screenshot: str.optional(),
});

/**
 * Only the identity of a subject is checked; everything else passes through untouched — but for a
 * task (above).
 */
export const SubjectSchema = z
  .looseObject({
    kind: str,
    uid: str,
    label: str,
  })
  .superRefine((subject, ctx) => {
    if (subject.kind !== "task") return;
    const task = TaskSubjectSchema.safeParse(subject, { reportInput: true });
    for (const issue of task.success ? [] : task.error.issues) ctx.addIssue({ ...issue });
  });

const base = { id: str, at: str, round: num.int() };

/** The Effect an objection is about. */
const EffectSchema = z.looseObject({
  page: str,
  label: str,
  keys: z.array(str),
  value: z.looseObject({ what: str, base: str, branch: str }).optional(),
  item: str.optional(),
});

/** The group a remark is an exception in (`RemarkGroup`, types.ts). */
export const RemarkGroupSchema = z.looseObject({
  key: str,
  label: str,
  size: z.number(),
  rule: str,
});

/** What said an accepted change is the same in both versions (`SameBy`): kept as it came, a newer way to say so too. */
const ProofSchema = z.array(z.looseObject({ how: str, names: z.array(str) }));

const KnownMessageSchema = z.discriminatedUnion(
  "type",
  [
    z.looseObject({
      ...base,
      from: z.literal("person"),
      type: z.literal("remark"),
      text: str,
      question: z.literal(true).optional(),
      fix: z.literal(true).optional(),
      ask: str.optional(),
      group: RemarkGroupSchema.optional(),
      was: str.optional(),
    }),
    z.looseObject({
      ...base,
      from: z.literal("person"),
      type: z.enum(["accept", "unaccept"]),
      note: str.optional(),
      sig: str.optional(),
      vals: z.array(str).optional(),
      was: str.optional(),
      part: str.optional(),
      proof: ProofSchema.optional(),
    }),
    z.looseObject({
      ...base,
      from: z.literal("person"),
      type: z.literal("objection"),
      effect: EffectSchema,
      text: str.optional(),
    }),
    z.looseObject({
      ...base,
      from: z.literal("person"),
      type: z.literal("withdraw"),
      re: str,
    }),
    z.looseObject({
      ...base,
      from: z.literal("agent"),
      type: z.enum(["taken", "done", "answered"]),
      re: str,
      text: str.optional(),
    }),
  ],
  {
    error:
      "message type must be remark, accept, unaccept, objection, withdraw, taken, done or answered",
  },
);

const KNOWN_TYPES: ReadonlySet<string> = new Set(
  KnownMessageSchema.options.flatMap((o) => {
    const t = o.shape.type;
    return "options" in t ? [...t.options] : [t.value];
  }),
);

/** What an unknown message is held to: enough to be joined by id and ordered by time. */
const OtherMessageSchema = z.looseObject({ id: str, at: str, type: str });

/**
 * A message type this version does not know (written by a newer or an older one) is not a
 * reason to refuse the whole file — the person would see a review without their accepts. It is kept
 * as it came, and every reader that matches by `type` passes it by. A known type is still checked
 * strictly, with its path.
 */
const MessageSchema = z.unknown().superRefine((message, ctx) => {
  const type =
    typeof message === "object" && message !== null ? (message as { type?: unknown }).type : null;
  const schema =
    typeof type === "string" && !KNOWN_TYPES.has(type) ? OtherMessageSchema : KnownMessageSchema;
  const parsed = schema.safeParse(message);
  for (const issue of parsed.success ? [] : parsed.error.issues) ctx.addIssue({ ...issue });
});

const RoundSchema = z.looseObject({
  n: num.int(),
  base: str,
  branch: str,
  at: str,
  readyAt: str.optional(),
  returnedAt: str.optional(),
  comparedAt: str.optional(),
  openedAt: str.optional(),
});

const ItemSchema = z.looseObject({
  id: str,
  subject: SubjectSchema,
  files: z.array(str),
  edits: z.array(str).optional(),
  seenIn: num,
  gone: num.optional(),
  firstIn: num.optional(),
  changedIn: num.optional(),
  foundAt: num.optional(),
  thread: z.array(MessageSchema),
});

/** The lines a comment is about (`NoteLines`). */
const NoteLinesSchema = z.looseObject({
  file: str,
  side: z.enum(["base", "branch"], { error: "side must be base or branch" }),
  from: num.int(),
  to: num.int(),
  first: str,
  digest: str,
});

/** The change a comment is on (`NoteChange`). */
const NoteChangeSchema = z.looseObject({
  n: num.int(),
  name: str,
  part: str.optional(),
  code: z.array(str),
  lines: NoteLinesSchema.optional(),
  decision: z.looseObject({ what: str, code: z.array(str) }).optional(),
  others: num.int(),
  also: z.array(str).optional(),
});

const taken = z.looseObject({ at: str, sent: z.boolean() });

/** A comment of no item — a person's remark with its round and the agent's answers (`ReviewFile.branchNotes`). */
const BranchNoteSchema = z.looseObject({
  ...base,
  from: z.literal("person"),
  type: z.literal("remark"),
  text: str,
  question: z.literal(true).optional(),
  fix: z.literal(true).optional(),
  ask: str.optional(),
  group: RemarkGroupSchema.optional(),
  reason: str.optional(),
  change: NoteChangeSchema.optional(),
  take: z.literal(true).optional(),
  sentIn: z.number().optional(),
  // A word of a kind this version does not know is kept and passed by (notes.ts `answerOf`), as in an item's thread.
  answers: z
    .array(
      z.looseObject({
        ...base,
        from: z.literal("agent"),
        type: str,
        re: str,
        text: str.optional(),
      }),
    )
    .optional(),
  withdrawn: taken.optional(),
  accepted: taken.optional(),
});

/** The person's last word on a change of the branch (`ChangeWord`). */
const ChangeWordSchema = z.looseObject({
  key: str,
  type: z.enum(["accept", "unaccept"], { error: "type must be accept or unaccept" }),
  at: str,
  unseen: z.literal(true).optional(),
  proof: ProofSchema.optional(),
});

/** A mark «read» on what cannot be shown (`ReadMark`). */
const ReadMarkSchema = z.looseObject({ key: str, of: str, at: str, on: z.boolean() });

const fields = {
  branch: str,
  rounds: z.array(RoundSchema),
  items: z.array(ItemSchema),
  conflict: z.looseObject({ at: str, main: str, sha: str, files: z.array(str) }).optional(),
  filledAt: z.number().optional(),
  startedOverAt: str.optional(),
  branchNotes: z.array(BranchNoteSchema).optional(),
  changes: z.array(ChangeWordSchema).optional(),
  reads: z.array(ReadMarkSchema).optional(),
};

const ReviewSchema = z.looseObject({
  version: z.literal(REVIEW_VERSION, { error: `version must be ${REVIEW_VERSION}` }),
  ...fields,
  joined: z.record(str, str).optional(),
});

/**
 * What `fromV1` reads of an element's subject — its anchor (the join keys by it) and its diff
 * item's changes (its result over pages is made of them). Version 2 never reads them so: only version 1 checks them.
 */
const ElementV1Schema = z.looseObject({
  anchor: z.looseObject({}),
  item: z.looseObject({ changes: z.array(z.looseObject({ field: str })) }),
});

const ItemSchemaV1 = ItemSchema.superRefine((item, ctx) => {
  if (!isElementKind(item.subject.kind)) return;
  const element = ElementV1Schema.safeParse(item.subject, { reportInput: true });
  for (const issue of element.success ? [] : element.error.issues)
    ctx.addIssue({ ...issue, path: ["subject", ...issue.path] });
});

/**
 * Version 1: the same checks — what it is read by did not change — and an
 * element's anchor and changes, then `fromV1` (migrate.ts) makes it version 2.
 */
const ReviewSchemaV1 = z.looseObject({
  version: z.literal(1),
  ...fields,
  items: z.array(ItemSchemaV1),
});

/** `items[2].thread[0].re`. */
const pathOf = (path: ReadonlyArray<PropertyKey>): string =>
  path.reduce<string>(
    (acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${String(p)}` : String(p)),
    "",
  );

function explain(issue: z.core.$ZodIssue): string {
  const where = pathOf(issue.path) || "file";
  if (issue.code === "invalid_type" && issue.input === undefined) return `${where}: missing field`;
  return `${where}: ${issue.message}`;
}

export type ParsedReview =
  | { ok: true; review: ReviewFile }
  | { ok: false; error: string; why: Unreadable };

/** The text of a state file, or an already parsed value. The error names the first bad path. */
export function parseReview(json: unknown): ParsedReview {
  let value = json;
  if (typeof json === "string") {
    try {
      value = JSON.parse(json);
    } catch (e) {
      return {
        ok: false,
        why: "not-json",
        error: `Review file is not JSON: ${(e as Error).message}`,
      };
    }
  }
  const version =
    typeof value === "object" && value !== null ? (value as { version?: unknown }).version : null;
  // A file of version 1 is read by its own checks, then as version 2 (migrate.ts). Its error says so: the
  // person's accepts in it are not quietly read as an empty review.
  if (version === 1) {
    const wrong = (why: string): ParsedReview => ({
      ok: false,
      why: "shape",
      error: `Review file of version 1 has the wrong shape, it cannot be read as version ${REVIEW_VERSION} — ${why}`,
    });
    const old = ReviewSchemaV1.safeParse(value, { reportInput: true });
    if (!old.success) {
      const first = old.error.issues[0];
      return wrong(first ? explain(first) : "unknown error");
    }
    // Whatever else of an old shape the reading trips on is the same refusal, never an exception of the load.
    try {
      return { ok: true, review: fromV1(old.data as unknown as ReviewFileV1) };
    } catch (e) {
      return wrong((e as Error).message);
    }
  }
  // Version 2 has the same shape: its edits come with the first map (types.ts `REVIEW_VERSION`).
  if (version === 2) value = { ...(value as object), version: REVIEW_VERSION };
  else if (typeof version === "number" && version !== REVIEW_VERSION) {
    return {
      ok: false,
      why: "shape",
      error: `Review file is of version ${version}; this Twinfork reads versions 1 to ${REVIEW_VERSION}`,
    };
  }
  // Zod 4 leaves `input` out of an issue unless asked; `explain` needs it to tell missing from wrong.
  const parsed = ReviewSchema.safeParse(value, { reportInput: true });
  if (parsed.success) return { ok: true, review: parsed.data as unknown as ReviewFile };
  const first = parsed.error.issues[0];
  return {
    ok: false,
    why: "shape",
    error: `Review file has the wrong shape — ${first ? explain(first) : "unknown error"}`,
  };
}
