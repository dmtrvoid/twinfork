// Routes of the review, mounted by the portal under /api/pairs/:hash. Thin: the store decides,
// this validates the body, answers, and tells every open page when the review changed.
//   GET  review          { review, readiness, loadError?, lost? } (loadError — why the saved review was not used; lost —
//                        its draft was on disk and is gone); writes
//                        nothing (a GET needs no token, any page can send it)
//   POST review/seen     {upsert?, files?, gone?, drop?, moved?, seenOn?, opened?} → { review, readiness }; `opened` —
//                        the branch commit whose page the tab compared (the round is opened)
//   POST review/say      {item, type, text?, question?, note?, part?, batch?} → { message }; `batch` — an accept sent
//                        with others: 409 on a critical test item
//                        objection to an Effect: {item: <root>, type: "objection", effect, text?};
//                        its withdrawal: {item, type: "withdraw", re: <objection id>}
//   POST review/start-over   {} every accept and remark of the person is taken back, the items are counted as new
//                        → { review, readiness }; 409 on an older commit
//   POST review/return   {updateFromMain?} the branch goes back to the agent → whatever `returnWork`
//                        answers; `updateFromMain` — it is asked to take main in too
//   GET  review/wake     { state: "waiting" | "none" } who would pick up what «Send back» sends (WakeState)
//   GET  review/chat     { chat: boolean } a session of the branch has a chat to go back to («↩ Chat»)
//   POST review/chat     {} the keeper opens that chat in its app → { opened: true }; 404 — no such chat now
//   GET  review/code     ?path=a&path=b → { files } the edit of those files, base..branch from git
//   POST review/decide-log  one line of the «Decide» journal (src/compare/decide-log.ts `DecideLine`) → { ok }: appended
//                        to `reviews/<folder>.decide.jsonl` next to the draft; never the review itself
//   POST merge           {force?, seen?, checked?}
//   POST discard
// A pair on an older commit (`Pair.older`) — `seen` writes nothing, `say`, `return` and `merge` answer 409.
import { appendFileSync, mkdirSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { dirname } from "node:path";
import { z } from "zod";
import { decideLogPath } from "../branch-state.js";
import { HttpError } from "../http-error.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { ensureTwinforkDir } from "../state.js";
import { olderRefusal } from "../text/older-words.js";
import type { Pair, Returned, WakeState } from "../types.js";
import { codeOf } from "./code.js";
import { mergedAway } from "./list-ready.js";
import { readiness } from "./readiness.js";
import { RemarkGroupSchema, SubjectSchema } from "./schema.js";
import type { ReviewStore, SayInput, SeenUpdate } from "./store.js";
import type { Subject } from "./types.js";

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
  /** Write the round's remarks into the branch; the pair keeper does it. */
  returnWork(pair: Pair, opts: { updateFromMain?: boolean }): Promise<Returned>;
  /** Is an agent session listening for the comments of this branch. */
  wakeState(pair: Pair): Promise<WakeState>;
  /**
   * Can an agent take a remark of this branch — a session of it is open, listens, or one that ended can be continued —, and the
   * lines that say how to connect one when not (the same as `twinfork init` prints). Absent — not known.
   */
  agentOf?(pair: Pair): { on: boolean; connect: string[] };
  /** «↩ Chat»: is there a chat of the branch's agent to go back to. */
  hasChat(pair: Pair): boolean;
  /** Open it in the agent's app; false — none, or the opener could not start. */
  openChat(pair: Pair): Promise<boolean>;
  /** `req` — the request it came in: where the review's compare screen opens is said by its socket (a refusal names it). */
  merge(
    pair: Pair,
    force: boolean,
    req: IncomingMessage,
    seen?: string,
    checked?: readonly string[],
  ): Promise<unknown>;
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
      group: RemarkGroupSchema.optional(),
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
  seen: z
    .string()
    .regex(/^[0-9a-f]{7,64}$/i)
    .optional(),
});
const ReturnBody = z.object({ updateFromMain: z.boolean().optional() });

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
    const review = store.get();
    const r = readiness(review);
    return {
      review,
      // A branch merged away is not «ready to merge» — the screen and `twinfork status` say «merged».
      readiness: mergedAway(pair) ? { ...r, ready: false } : r,
      ...(store.loadError ? { loadError: store.loadError } : {}),
      ...(store.lost ? { lost: true } : {}),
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
        send(ctx.res, 200, { message: store.say(item, input) });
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
        const { updateFromMain } = await body(ctx, ReturnBody);
        await storeOf(ctx.pair); // so the keeper's changes of the review are broadcast
        send(ctx.res, 200, await deps.returnWork(ctx.pair, { updateFromMain }));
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
        const { force, seen, checked } = await body(ctx, MergeBody);
        send(ctx.res, 200, await deps.merge(ctx.pair, force === true, ctx.req, seen, checked));
      },
    },
    {
      method: "POST",
      path: "/api/pairs/:hash/discard",
      handler: async ({ res, pair }) => send(res, 200, await deps.discard(pair)),
    },
  ];
}
