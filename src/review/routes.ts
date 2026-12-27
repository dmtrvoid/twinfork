// Routes of the review, mounted by the portal under /api/pairs/:hash. Thin: the store decides,
// this validates the body, answers, and tells every open page when the review changed.
//   GET  review          { review, readiness, loadError?, lost?, agentFileUnreadable? } (loadError — why the saved review was
//                        not used; lost — its draft was on disk and is gone; agentFileUnreadable — the agent's copy in the
//                        branch does not read); writes nothing (a GET needs no token, any page can send it)
//   POST review/seen     {upsert?, files?, gone?, drop?, moved?, seenOn?, opened?} → { review, readiness }; `opened` —
//                        the branch commit whose page the tab compared (the round is opened)
//   POST review/say      {item, type, text?, question?, note?, part?, batch?} → { message }; `batch` — an accept sent
//                        with others: 409 on a critical test item; an accept of an edit nothing of which was shown: 409
//                        comment on a change of a branch told as reasons: {item: <the branch>, type: "remark", text, reason:
//                        <its key>, change?: {name, part?}, lines? | decision?}; the accept of the change goes with it
//                        objection to an Effect: {item: <root>, type: "objection", effect, text?};
//                        its withdrawal: {item, type: "withdraw", re: <objection id>}
//   POST reasons/accept  {keys, on, unseen?} the person accepts changes of a branch told as reasons, or takes that back: by the keys
//                        of the changes and of their parts → { review, readiness }; 409 on one of a block below,
//                        and on an older commit
//   POST review/same     {ids, on} the one accept of «Nothing differs», or that taken back: the rows the screen drew, by the uids of
//                        edits or the keys of changes; of them only what stands there now is accepted → { review, readiness };
//                        409 on an older commit
//   POST review/read     {ids, on} what cannot be shown is marked read, or not read; the rest as above
//   POST review/start-over   {} every accept and remark of the person is taken back, the items are counted as new
//                        → { review, readiness }; 409 on an older commit
//   POST review/return   {updateFromMain?, commit?} the branch goes back to the agent → whatever `returnWork`
//                        answers; `updateFromMain` — it is asked to take main in too
//   GET  review/wake     { state: "waiting" | "none" } who would pick up what «Send back» sends (WakeState)
//                        ; `agent.turn` — its turn running on the branch now (`AgentTurn`), `agent.stopped` — or how the last one there ended
//                        (`AgentStopped`)
//   POST review/answered the agent wrote an answer in its checkout (`twinfork reply`): the keeper reads it there now →
//                        { ok }; nothing of the request is read — a body has no way into the review
//   GET  review/chat     { chat: boolean } a session of the branch has a chat to go back to («↩ Chat»)
//   POST review/chat     {} the keeper opens that chat in its app → { opened: true }; 404 — no such chat now
//   GET  review/code     ?path=a&path=b → { files } the edit of those files, base..branch from git
//   POST review/decide-log  one line of the «Decide» journal (src/compare/decide-log.ts `DecideLine`) → { ok }: appended
//                        to `reviews/<folder>.decide.jsonl` next to the draft; never the review itself
//   POST merge           {force?, seen?, checked?, without?}
//   GET  merge/work      the reviewed work not committed (`UncommittedWork`), or null
//   POST merge/work      {of, message} that work committed by Twinfork → {sha}
//   GET  merge/folder    the folder a merge leaves where it is (main open nowhere), or null
//   POST merge/folder    that folder goes to main
//   POST discard
// A pair on an older commit (`Pair.older`) — `seen` writes nothing, `say`, `return` and `merge` answer 409.
import { appendFileSync, mkdirSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { dirname } from "node:path";
import { z } from "zod";
import { decideLogPath } from "../branch-state.js";
import { HttpError } from "../http-error.js";
import { REASON_KEY } from "../reasons/key.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { ensureTwinforkDir } from "../state.js";
import { olderRefusal } from "../text/older-words.js";
import { GATE } from "../text/pile-words.js";
import type { AgentStopped, AgentTurn, Pair, Returned, WakeState } from "../types.js";
import { changesOf, followed, type Told } from "./changes.js";
import { codeOf } from "./code.js";
import { mergedAway } from "./list-ready.js";
import { readiness } from "./readiness.js";
import { RemarkGroupSchema, SubjectSchema } from "./schema.js";
import type { ReturnAsk } from "./service.js";
import type { ReviewStore, SayInput, SeenUpdate } from "./store.js";
import type {
  KeptFolder,
  MergeAsk,
  MergeResult,
  Subject,
  Switched,
  UncommittedWork,
} from "./types.js";

export interface ReviewRoutesDeps {
  /** Main checkout of the reviewed repo. */
  root: string;
  /** Server-sent event to every open portal page. */
  broadcast(event: string, data: unknown): void;
  storeOf(pair: Pair): Promise<ReviewStore>;
  /** The same store for a GET: opening it for a read writes nothing (`Reviews.look`). */
  look(pair: Pair): Promise<ReviewStore>;
  /**
   * Settles once the branch map the keeper is writing into the review now is in it — a GET waits,
   * so what it says does not run ahead of the round's files (portal/map-writes.ts). None — at once.
   */
  written?(pair: Pair): Promise<void>;
  /** «Start over»: the branch map forgets the pages opened, with what was found on them (`BranchMaps.unsee`). None — no map. */
  unsee?(pair: Pair): Promise<void>;
  /** What the branch is told as now, by its agent or by a model; null — nobody told it, or the project's mode is off. */
  told(pair: Pair): Told | null;
  /** Write the round's remarks into the branch; the pair keeper does it. */
  returnWork(pair: Pair, opts: ReturnAsk): Promise<Returned>;
  /** The reviewed work not committed, and that work committed on the person's word. */
  uncommitted(pair: Pair): Promise<UncommittedWork | null>;
  commitWork(pair: Pair, of: string, message: string): Promise<{ sha: string }>;
  /** Is an agent session listening for the comments of this branch. */
  wakeState(pair: Pair): Promise<WakeState>;
  /**
   * Can an agent take a remark of this branch — a session of it is open, listens, or one that ended can be continued —, and the
   * lines that say how to connect one when not (the same as `twinfork init` prints); `turn` — it is at work now, `stopped` — it is known
   * to have stopped. Absent — not known.
   */
  agentOf?(pair: Pair): {
    on: boolean;
    connect: string[];
    turn?: AgentTurn;
    stopped?: AgentStopped;
  };
  /** Read the agent's answers of the branch now, the uncommitted copy in its checkout too. */
  answered(pair: Pair): Promise<void>;
  /** «↩ Chat»: is there a chat of the branch's agent to go back to. */
  hasChat(pair: Pair): boolean;
  /** Open it in the agent's app; false — none, or the opener could not start. */
  openChat(pair: Pair): Promise<boolean>;
  /** `req` — the request it came in: where the review's compare screen opens is said by its socket (a refusal names it). */
  merge(pair: Pair, force: boolean, req: IncomingMessage, how: MergeAsk): Promise<MergeResult>;
  /** The merge went and its answer is sent: both versions stop. */
  merged(pair: Pair): void;
  /** The project's folder a merge would leave on its branch, main being open nowhere; null — main is open in a folder. */
  folderKept(): Promise<KeptFolder | null>;
  /** That folder goes to main: the person's press after the merge. */
  switchToMain(): Promise<Switched>;
  discard(pair: Pair): Promise<unknown>;
}

const strings = z.array(z.string(), { error: "a list of strings required" });

const SeenBody = z.object({
  upsert: z
    .array(SubjectSchema, { error: "upsert — a list of items with kind, uid and label" })
    .optional(),
  files: z.record(z.string(), strings).optional(),
  gone: strings.optional(),
  drop: strings.optional(),
  moved: z.record(z.string(), z.string()).optional(),
  seenOn: z.record(z.string(), z.string()).optional(),
  opened: z.string({ error: "opened — the branch commit the page was compared on" }).optional(),
});

const item = z.string({ error: "item id required in “item”" });
/** One change inside the item the word is about — a mark on a row of the lens (`OnPart`, types.ts). */
const part = z.string().optional();

/** The lines of a change a comment is about (`LinesAt`, types.ts). */
const LinesAtSchema = z.object({
  file: z.string(),
  side: z.enum(["base", "branch"]),
  from: z.number().int(),
  to: z.number().int(),
});

/** A press takes a change with its parts: no more keys than that. */
const AcceptBody = z.object({
  keys: z
    .array(z.string().regex(REASON_KEY), { error: "keys — the keys of a change and of its parts" })
    .min(1)
    .max(64),
  on: z.boolean({ error: "on — true or false" }),
  /** A page of an earlier Twinfork accepts without seeing it, and says so: refused. */
  unseen: z.boolean().optional(),
});

/** The rows of a block of the panel, as it was drawn (`Readiness.same`, `Readiness.reads`). */
const RowsBody = z.object({
  ids: z
    .array(z.string().max(4096), {
      error: "ids — the rows, by the uids of edits or the keys of changes",
    })
    .min(1)
    .max(1000),
  on: z.boolean({ error: "on — true or false" }),
});

const SayBody = z.discriminatedUnion(
  "type",
  [
    z.object({
      item,
      type: z.literal("remark"),
      text: z.string().optional(),
      question: z.boolean().optional(),
      fix: z.boolean().optional(),
      re: z.string().optional(),
      ask: z.literal("proof").optional(),
      group: RemarkGroupSchema.optional(),
      reason: z.string().regex(REASON_KEY, { error: "reason — a reason's key" }).optional(),
      change: z.object({ name: z.string(), part: z.string().optional() }).optional(),
      lines: LinesAtSchema.optional(),
      decision: z.string().optional(),
      take: z.boolean().optional(),
    }),
    z.object({
      item,
      type: z.enum(["accept", "unaccept"]),
      note: z.string().optional(),
      part,
      batch: z.boolean().optional(),
    }),
    z.object({
      item,
      type: z.literal("objection"),
      effect: z.object(
        {
          page: z.string().optional(),
          keys: z.array(z.string()).optional(),
          label: z.string().optional(),
          item: z.string().optional(),
        },
        { error: "Effect required in “effect”: {page, keys} or {page, label} or {item}" },
      ),
      text: z.string().optional(),
    }),
    z.object({
      item,
      type: z.literal("withdraw"),
      re: z.string({ error: "objection id required in “re”" }),
    }),
  ],
  { error: "type — remark, accept, unaccept, objection or withdraw" },
);

/** `seen` goes to git as a revision: a commit id, nothing else. */
const MergeBody = z.object({
  force: z.boolean().optional(),
  /** «I checked these N myself»: the files whose places the person checked (`Readiness.unproven` ids). */
  checked: z.array(z.string().max(4096)).max(1000).optional(),
  /** «Merge without them»: the files of the reviewed work not committed that stay out. */
  without: z.array(z.string().max(4096)).optional(),
  seen: z
    .string()
    .regex(/^[0-9a-f]{7,64}$/i)
    .optional(),
});
const ReturnBody = z.object({
  updateFromMain: z.boolean().optional(),
  commit: z.boolean().optional(),
});
const CommitBody = z.object({
  of: z.string().regex(/^[0-9a-f]{40,64}$/),
  message: z.string().trim().min(1).max(5000),
});

/** A line of the «Decide» journal: its class and time checked, the rest kept as the screen wrote it. */
const DecideLineBody = z.looseObject({
  t: z.string(),
  class: z.enum(["new-page", "same-page", "back", "returned", "epoch"]),
  items: z.array(z.looseObject({ uid: z.string() })),
});

/** The body of a request as the schema reads it, or a 400 naming the field. */
async function body<T>(ctx: PairCtx, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await readJson(ctx.req));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const path = issue?.path.join(".");
  throw new HttpError(
    400,
    `Request body: ${path ? `${path} — ` : ""}${issue?.message ?? "wrong shape"}`,
  );
}

export function reviewRoutes(deps: ReviewRoutesDeps): Route<PairCtx>[] {
  const { broadcast } = deps;
  /** What the screen is told of a review: the review, where it stands, why the saved one was not used. */
  const snapshot = (store: ReviewStore, pair: Pair) => {
    const told = deps.told(pair);
    // The screen knows each change by the key it has now.
    const review = followed(store.get(), changesOf(told));
    const r = readiness(review, told);
    return {
      review,
      // A branch merged away is not «ready to merge» — the screen and `twinfork status` say «merged».
      readiness: mergedAway(pair) ? { ...r, ready: false } : r,
      ...(store.loadError ? { loadError: store.loadError } : {}),
      ...(store.lost ? { lost: true } : {}),
      ...(store.agentFileUnreadable ? { agentFileUnreadable: store.agentFileUnreadable } : {}),
    };
  };
  // One subscription per store, however many requests ask for it.
  // The pair as the last request saw it: an event tells the readiness of the pair as it stands, not as it stood at wiring.
  const wired = new WeakMap<ReviewStore, Pair>();
  const storeOf = async (pair: Pair, read = false): Promise<ReviewStore> => {
    const store = await (read ? deps.look(pair) : deps.storeOf(pair));
    const first = !wired.has(store);
    wired.set(store, pair);
    if (first) {
      store.onChange(() => {
        const now = wired.get(store) ?? pair;
        broadcast("review", { hash: now.hash, ...snapshot(store, now) });
      });
    }
    return store;
  };
  const review = "/api/pairs/:hash/review";
  // On an older commit the review is read only — a decision waits for the latest commit.
  const latest = (pair: Pair) => {
    if (pair.older) throw new HttpError(409, olderRefusal(pair.older));
  };
  return [
    {
      method: "GET",
      path: review,
      handler: async ({ res, pair }) => {
        await deps.written?.(pair);
        send(res, 200, snapshot(await storeOf(pair, true), pair));
      },
    },
    {
      method: "POST",
      path: `${review}/seen`,
      handler: async (ctx) => {
        const parsed = await body(ctx, SeenBody);
        const store = await storeOf(ctx.pair);
        // An older commit's screen does not write what it finds: the review is the latest commit's. The keeper's
        // version is the answer, and the tab takes it (review-sync: the keeper wins).
        if (ctx.pair.older) return send(ctx.res, 200, snapshot(store, ctx.pair));
        const update: SeenUpdate = {
          ...parsed,
          upsert: parsed.upsert as unknown as Subject[] | undefined,
        };
        store.see(update);
        send(ctx.res, 200, snapshot(store, ctx.pair));
      },
    },
    {
      method: "POST",
      path: `${review}/say`,
      handler: async (ctx) => {
        latest(ctx.pair);
        const { item, ...rest } = await body(ctx, SayBody);
        const input: SayInput = rest.type === "remark" ? { ...rest, text: rest.text ?? "" } : rest;
        const store = await storeOf(ctx.pair);
        const told = input.type === "remark" && input.reason ? deps.told(ctx.pair) : null;
        send(ctx.res, 200, { message: store.say(item, input, told) });
      },
    },
    {
      method: "POST",
      path: "/api/pairs/:hash/reasons/accept",
      handler: async (ctx) => {
        latest(ctx.pair);
        const { keys, on, unseen } = await body(ctx, AcceptBody);
        if (on && unseen) throw new HttpError(409, GATE.notShown);
        const store = await storeOf(ctx.pair);
        store.acceptChanges(keys, on, deps.told(ctx.pair));
        send(ctx.res, 200, snapshot(store, ctx.pair));
      },
    },
    {
      method: "POST",
      path: `${review}/same`,
      handler: async (ctx) => {
        latest(ctx.pair);
        const { ids, on } = await body(ctx, RowsBody);
        const store = await storeOf(ctx.pair);
        store.acceptSame(ids, on, deps.told(ctx.pair));
        send(ctx.res, 200, snapshot(store, ctx.pair));
      },
    },
    {
      method: "POST",
      path: `${review}/read`,
      handler: async (ctx) => {
        latest(ctx.pair);
        const { ids, on } = await body(ctx, RowsBody);
        const store = await storeOf(ctx.pair);
        store.markRead(ids, on, deps.told(ctx.pair));
        send(ctx.res, 200, snapshot(store, ctx.pair));
      },
    },
    {
      method: "POST",
      path: `${review}/start-over`,
      handler: async (ctx) => {
        latest(ctx.pair);
        const store = await storeOf(ctx.pair);
        await deps.unsee?.(ctx.pair);
        store.startOver();
        send(ctx.res, 200, snapshot(store, ctx.pair));
      },
    },
    {
      method: "POST",
      path: `${review}/return`,
      handler: async (ctx) => {
        latest(ctx.pair);
        const ask = await body(ctx, ReturnBody);
        await storeOf(ctx.pair); // so the keeper's changes of the review are broadcast
        send(ctx.res, 200, await deps.returnWork(ctx.pair, ask));
      },
    },
    {
      method: "POST",
      path: `${review}/decide-log`,
      handler: async (ctx) => {
        const line = await body(ctx, DecideLineBody);
        // The journal is Twinfork's own record next to the draft: an older commit's screen writes it too.
        const file = decideLogPath(deps.root, ctx.pair.branch);
        // `state/` stays out of the person's commits (.twinfork/.gitignore) before anything is written in it.
        ensureTwinforkDir(deps.root);
        mkdirSync(dirname(file), { recursive: true });
        appendFileSync(file, `${JSON.stringify(line)}\n`);
        send(ctx.res, 200, { ok: true });
      },
    },
    {
      method: "GET",
      path: `${review}/code`,
      handler: async ({ res, pair, url }) => {
        const paths = url.searchParams.getAll("path").filter((p) => p && !p.startsWith("-"));
        const { base, branch } = pair.sides;
        send(res, 200, { files: await codeOf(deps.root, base.sha, branch.sha, paths) });
      },
    },
    {
      method: "GET",
      path: `${review}/wake`,
      handler: async (ctx) =>
        send(ctx.res, 200, {
          state: await deps.wakeState(ctx.pair),
          ...(deps.agentOf ? { agent: deps.agentOf(ctx.pair) } : {}),
        }),
    },
    {
      method: "POST",
      path: `${review}/answered`,
      handler: async (ctx) => {
        await storeOf(ctx.pair); // so what the keeper reads is broadcast
        await deps.answered(ctx.pair);
        send(ctx.res, 200, { ok: true });
      },
    },
    {
      method: "GET",
      path: `${review}/chat`,
      handler: (ctx) => send(ctx.res, 200, { chat: deps.hasChat(ctx.pair) }),
    },
    {
      method: "POST",
      path: `${review}/chat`,
      handler: async (ctx) => {
        if (!(await deps.openChat(ctx.pair))) {
          return send(ctx.res, 404, { error: "No agent chat to go back to" });
        }
        send(ctx.res, 200, { opened: true });
      },
    },
    {
      method: "POST",
      path: "/api/pairs/:hash/merge",
      handler: async (ctx) => {
        latest(ctx.pair);
        const { force, seen, checked, without } = await body(ctx, MergeBody);
        const how = { seen, checked, without };
        const done = await deps.merge(ctx.pair, force === true, ctx.req, how);
        send(ctx.res, 200, done);
        // The page has its answer first: its window says that the versions stop, not that they went.
        if (done.ok) deps.merged(ctx.pair);
      },
    },
    {
      method: "GET",
      path: "/api/pairs/:hash/merge/work",
      handler: async ({ res, pair }) => send(res, 200, { work: await deps.uncommitted(pair) }),
    },
    {
      method: "POST",
      path: "/api/pairs/:hash/merge/work",
      handler: async (ctx) => {
        latest(ctx.pair);
        const { of, message } = await body(ctx, CommitBody);
        send(ctx.res, 200, await deps.commitWork(ctx.pair, of, message));
      },
    },
    {
      method: "GET",
      path: "/api/pairs/:hash/merge/folder",
      handler: async ({ res }) => send(res, 200, { stays: await deps.folderKept() }),
    },
    {
      method: "POST",
      path: "/api/pairs/:hash/merge/folder",
      handler: async ({ res }) => send(res, 200, await deps.switchToMain()),
    },
    {
      method: "POST",
      path: "/api/pairs/:hash/discard",
      handler: async ({ res, pair }) => send(res, 200, await deps.discard(pair)),
    },
  ];
}
