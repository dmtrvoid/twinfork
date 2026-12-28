// The pair keeper's HTTP API as typed calls: what the compare screen and `twinfork replay`
// ask of the daemon. The URLs, methods, bodies and the wire types of the routes are known
// here and nowhere else on the client side. Runs in the browser (origin "", relative URLs)
// and in the CLI (origin of the daemon); fetch and EventSource are injectable, so a fake
// keeper — or a fake `fetch` under the real client — stands in for the daemon in tests.

import type { AgentSession, TurnState, WakeState } from "../adapters/types.js";
import type {
  ActionFindings,
  DataFacts,
  DataWriter,
  ObservedAction,
  RequestWindows,
  SchemaChange,
  WroteFact,
} from "../backend/types.js";
import type { BaseTestsReply, TestsMode } from "../basetests/types.js";
import type { BranchMap, HowDrawn } from "../branchmap/types.js";
import type { DecideLine } from "../compare/decide-log.js";
import type { DeviceChoice } from "../compare/device-choice.js";
import type { MobileReason } from "../compare/mobile-hint.js";
import type { DrawnComponent, DrawnElement } from "../compare/protocol.js";
import type { PlayItem } from "../compare/replay.js";
import type { LogMarks, PairLogs } from "../compare/service-log.js";
import type { ProjectCommand } from "../compare/steps.js";
import type { PairView, ProbeApp } from "../compare/view.js";
import type { SwapVariant } from "../data/perturb.js";
import type { NoisyField, NoisyFields, RequestFact } from "../data/types.js";
import { type PlacesClient, placesClient } from "../places/client.js";
import type { PlacesReply } from "../places/types.js";
import type { AnswerRule } from "../proxy/answers.js";
import type { DocumentAnswer } from "../proxy/types.js";
import type { ReasonsFile } from "../reasons/types.js";
import type { ArchivedReview } from "../review/archive.js";
import type { CodeFile } from "../review/code.js";
import type {
  AgentFileUnreadable,
  DiscardResult,
  KeptFolder,
  MergeAsk,
  MergeResult,
  Message,
  Readiness,
  ReviewFile,
  SayInput,
  SeenUpdate,
  Switched,
  UncommittedWork,
} from "../review/types.js";
import type { ScenarioFile, ScenarioInfo } from "../scenarios/format.js";
import { bodyOf } from "../scenarios/items-wire.js";
import type { ReplayResult, ReplayView } from "../scenarios/replay-types.js";
import type { SummaryPreview } from "../summary/summary.js";
import type {
  AgentStopped,
  AgentTurn,
  BranchCommits,
  BranchInfo,
  DbPoint,
  OldestPair,
  Pair,
  Returned,
  Side,
  StepId,
} from "../types.js";
import type { TellingBy } from "./awaited.js";
import type { AllowedCommands } from "./command-routes.js";
import { metaOf, ROOT_META, TOKEN_HEADER, TOKEN_META } from "./token.js";
import type { TriedWays } from "./ways-routes.js";

/** The pair's view for the compare screen; «not-ready» while the pair is still starting. */
export type ViewResult = { state: "ready"; view: PairView } | { state: "not-ready" };

/**
 * A start of a pair: it is up and running its steps, or the limit of live pairs is reached and
 * the person decides whether to stop `oldest` (then start again with `stop: oldest.hash`).
 */
export type StartResult =
  /** `waiting` — the newer code the versions were not moved to: the person moves them (`create`: `keep`, `session`). */
  | { state: "started"; pair: Pair; waiting?: string }
  | { state: "limit"; error: string; oldest: OldestPair; live: number };

/** Server-sent events of the keeper, by name. */
/** What `GET reasons` answers of a branch nobody told (portal/reasons-routes.ts). */
export interface NoTelling {
  reasons: null;
  /** Why the agent's own file is not taken. */
  error?: string;
  /** The project's reasons mode is off. */
  off?: true;
  /** An agent's shell started the review then (ms): its telling is on the way. */
  awaited?: number;
  /** The agent it was awaited of has stopped, then (ms): nobody tells the branch now. Missing — not known to have. */
  stopped?: number;
}

export interface KeeperEvents {
  /** The whole list, once, when the stream opens. */
  pairs(list: Pair[]): void;
  pair(pair: Pair): void;
  /** `discarded` — with its branch. */
  removed(e: { hash: string; discarded?: true }): void;
  /** `twinfork replay` started a run of this pair's scenarios. */
  replay(e: { hash: string; id: string }): void;
  /** The review of a pair changed (a verdict, a remark, items seen in another tab). */
  review(e: ReviewEvent): void;
  /** The branch map of a pair was recomputed. */
  branchmap(e: { hash: string; map: BranchMap }): void;
  /** The branch's scenario files changed (a commit of the agent): lists read them again. */
  scenarios(e: { hash: string }): void;
  /** The agent's `.twinfork/reasons.json` changed (a commit of only it moves no pair): the panel reads it again. */
  reasons(e: { hash: string }): void;
  /** An agent's session came to a branch or left it, its turn began or ended, or was heard of (`until` moved): the branches. */
  sessions(e: { branches: string[] }): void;
  /** Where the pair's edits show, and what the search for their records found (src/places/), after each step of it. */
  places(e: PlacesReply & { hash: string }): void;
  /**
   * The stream (re)connected; `restarted` — the keeper behind it was started anew meanwhile: it has
   * none of the proxies a screen had asked for, and its token is a new one (the client has taken it).
   */
  open(restarted?: boolean): void;
}

/** Can an agent take a remark of the branch, and how to connect one when not (review/routes.ts `agentOf`). */
export interface AgentHere {
  on: boolean;
  connect: string[];
  /** Its turn running on the branch now; missing — none is known to run. Read anew on `sessions`. */
  turn?: AgentTurn;
  /** None runs, and the last one there is known to be over. */
  stopped?: AgentStopped;
}

export interface ReviewState {
  review: ReviewFile;
  readiness: Readiness;
  /** Why the saved review was not used and the review started from the branch's file. */
  loadError?: string;
  /** The decisions of this review were on disk and are gone (`.twinfork/state` removed): decide again. */
  lost?: true;
  /** The agent's copy of the review in the branch does not read: its answers are not taken. */
  agentFileUnreadable?: AgentFileUnreadable;
}

export type ReviewEvent = ReviewState & { hash: string };

/** The part of EventSource the client uses. */
export interface EventSourceLike {
  addEventListener(type: string, listener: (e: { data?: string }) => void): void;
  close(): void;
}

/** What the keeper says about itself: the repo it keeps pairs of. */
export interface KeeperMeta {
  repo: string;
  root: string;
  running: number;
  /** The test user from config.yml; null — the project has no login. */
  login: string | null;
  /** A newer version of Twinfork than the keeper's (`twinfork update`); missing — none, or the check is off. */
  update?: string | null;
}

export interface KeeperClient {
  meta(): Promise<KeeperMeta>;
  /** The device the repository's versions are shown on (src/pairs/device-setting.ts). */
  device(): Promise<DeviceChoice>;
  setDevice(choice: DeviceChoice): Promise<void>;
  /** Does the pair's web app look like a phone's (src/compare/mobile-hint.ts); `reason` null — no sign of it. */
  mobileHint(hash: string, service: string): Promise<{ reason: MobileReason | null }>;
  /** Local branches not merged into main, the ones open in a worktree first. */
  branches(): Promise<BranchInfo[]>;
  /** Is the branch in the repository at all (local, or a remote's): the window `/review/<branch>` with no review. */
  branchKnown(name: string): Promise<boolean>;
  /**
   * `view` of the pair: proxies of both versions. With `loginOn` the login mode is set first (a
   * POST: signed in with the test user, or anonymous) and the view then reads it; without — the
   * mode as it is. Throws on an error answer.
   */
  view(hash: string, loginOn?: boolean): Promise<ViewResult>;
  /** The versions open logged out while a change only a guest sees is shown (`on`), and as they were after it. */
  asGuest(hash: string, on: boolean): Promise<unknown>;
  /** An action the session observed (its Effect) → what the keeper found of it. */
  observe(hash: string, action: ObservedAction): Promise<ActionFindings>;
  /** What each version wrote over a span of time (writing requests, rows grown; a part not known — null). */
  wrote(hash: string, span: { t0: number; t1: number }): Promise<WroteFact>;
  /**
   * The time since the last such word was `whose` → what wrote to the databases so far; null — the versions have none. `settle` —
   * the requests under way end first.
   */
  dataWas(hash: string, whose: DataWriter, settle: boolean): Promise<DataFacts | null>;
  /**
   * Each version's data requests in its window (what was asked and answered); past a cursor
   * (`after`), only those that came after it.
   */
  requests(hash: string, windows: RequestWindows): Promise<Record<Side, RequestFact[]>>;
  /** The project's noisy fields — marked by the person, and found in this pair. */
  noise(hash: string): Promise<NoisyFields>;
  /** Mark a field «always differs — don't compare» (`on`) or unmark it → the marks. */
  markNoise(hash: string, field: NoisyField, on: boolean): Promise<{ marked: NoisyField[] }>;
  /** Schema of base against branch, one change per item. */
  schema(hash: string): Promise<SchemaChange[]>;
  /** The state of the tests of base on the branch's code (the keeper runs them in the background). */
  baseTests(hash: string): Promise<BaseTestsReply>;
  /** «Run again»: a new run on the pair's commits. */
  baseTestsAgain(hash: string): Promise<void>;
  /** «■ Stop», the repository's mode (the pair runs again in it), the pair's «Run on every commit». */
  baseTestsStop(hash: string): Promise<void>;
  baseTestsMode(hash: string, mode: TestsMode): Promise<void>;
  baseTestsAuto(hash: string, on: boolean): Promise<void>;
  /** What each version's proxy last gave a page request, by service (why an agent is silent). */
  answers(hash: string): Promise<Record<Side, Record<string, DocumentAnswer | null>>>;
  /**
   * A scenario's answer step, set in the pair's proxies by the portal's player — the only way a rule
   * gets there (a version's page cannot). Throws on a refusal (the pair's proxies down, a bad rule).
   */
  answerRule(hash: string, rule: AnswerRule): Promise<void>;
  /** The clock of the pages both versions open from now on, moved by `shift` ms; null — the real one. */
  setClock(hash: string, shift: number | null): Promise<void>;
  /** A scenario's data step in one version: rows into its own database (`POST data-step`). */
  putRows(
    hash: string,
    step: { side: Side; table: string; rows: Array<Record<string, unknown>> },
  ): Promise<void>;
  /** The commands scenarios may run by the person's word (`databases` — those of the versions are Twinfork's own copies). */
  allowedCommands(hash: string): Promise<AllowedCommands>;
  /** The person's yes to these commands, kept in the project's config. */
  allowCommands(hash: string, commands: readonly ProjectCommand[]): Promise<AllowedCommands>;
  /** A scenario's command step in one version, to its end or until `stop`. Throws in the keeper's words. */
  runCommand(hash: string, side: Side, command: ProjectCommand, stop: AbortSignal): Promise<void>;
  /** What the services of both versions wrote to their logs since these places; null — only where the logs end. */
  serviceLogs(hash: string, since: LogMarks | null): Promise<PairLogs>;
  /** The branch's probe ports (one per web service with a changed data file); none — nothing to probe. */
  probe(hash: string): Promise<{ apps: ProbeApp[] }>;
  /** How the probe ports move the data files from now on. Throws when no probe is up. */
  probeSwap(hash: string, variant: SwapVariant): Promise<void>;
  pairs: {
    /**
     * Start a pair of `branch` (or bring the one that is there up, per `mode`); the keeper finds
     * the folder the branch is open in. `stop` — the oldest live pair the person agreed to stop.
     */
    create(req: {
      branch: string;
      mode?: "reuse" | "recreate";
      stop?: string;
      /** «Back to the commit»: the tip as committed, the folder's uncommitted work left out. */
      committed?: boolean;
      /** Nobody asked to see newer code (an agent's stop): versions on screen stay on theirs. */
      keep?: boolean;
      /** The session of the agent that says its code is done: its word moves the versions once a turn. */
      session?: string;
    }): Promise<StartResult>;
    /** Start a stopped pair again; `stop` — as in `create`. */
    start(hash: string, stop?: string): Promise<StartResult>;
    stop(hash: string): Promise<{ ok: true }>;
    /** Stop the pair and remove its processes, databases and worktrees. */
    remove(hash: string): Promise<{ ok: true; archived?: ArchivedReview }>;
    /** Run a failed step again, and the ones after it. */
    retry(hash: string, side: Side, step: StepId): Promise<{ ok: true }>;
    /** «Follow the branch»: a stopped review starts itself on the branch's new code (`Pair.autoFollow`). */
    autoFollow(hash: string, on: boolean): Promise<Pair>;
    /** Both databases saved as a new point; answers once both versions are up again. */
    savePoint(hash: string, name?: string): Promise<{ point: DbPoint }>;
    /** Both databases reset to point `id`; answers once both versions are up again. */
    resetTo(hash: string, id: string): Promise<{ point: DbPoint }>;
    /** The branch's commits, newest first, for the commit pill. */
    commits(hash: string): Promise<BranchCommits>;
    /** The branch version goes to an older commit of the branch; null — back to its tip. */
    hold(hash: string, sha: string | null): Promise<StartResult>;
    /** The review opened in the system's browser, on the keeper's machine; the address is the keeper's own. */
    openReview(hash: string, now?: boolean): Promise<{ opened: true }>;
    /** An agent's shell started this review: the explanation of the branch is on the way. `by` — whose shell, when it is known. */
    awaitTelling(hash: string, by?: TellingBy): Promise<{ awaited: true }>;
    /** The whole log of a step (`base/install`) or a service (`branch/service-web`), as text. */
    log(hash: string, name: string): Promise<string>;
    /** Where that log can be opened in a browser tab. */
    logUrl(hash: string, name: string): string;
  };
  scenarios: {
    list(hash: string): Promise<ScenarioInfo[]>;
    get(hash: string, name: string): Promise<ScenarioFile>;
    save(hash: string, name: string, body: unknown): Promise<ScenarioFile>;
    rename(hash: string, name: string, to: string): Promise<ScenarioFile>;
    remove(hash: string, name: string): Promise<{ ok: true }>;
  };
  replay: {
    /** A run from the CLI that no screen has taken yet. */
    pending(hash: string): Promise<{ pending: { id: string; ways?: true } | null }>;
    /** «Run all»: the CLI starts a run, the open screens are told by SSE. */
    start(hash: string, items?: PlayItem[]): Promise<ReplayView>;
    /** The screen takes the run; only the first one is accepted, and gets what the CLI brought to play (`items`). */
    ack(hash: string, id: string): Promise<{ accepted: boolean; items?: PlayItem[] }>;
    result(hash: string, id: string, body: ReplayResult): Promise<{ ok: true }>;
    /** One long poll; null — nothing changed within `maxMs`. */
    wait(hash: string, id: string, maxMs: number): Promise<ReplayView | null>;
    /** The command gives the run up while no screen has taken it. */
    cancel(hash: string, id: string): Promise<{ cancelled: boolean }>;
  };
  /** Where the ways to the agent's changes led (ways-routes.ts); null — not tried yet. */
  ways: {
    tried(hash: string): Promise<{ tried: TriedWays | null }>;
    say(hash: string, tried: TriedWays): Promise<void>;
  };
  sessions: {
    put(s: {
      id: string;
      agent: string;
      dir: string;
      branch: string;
      chat?: string;
    }): Promise<AgentSession>;
    get(id: string): Promise<AgentSession>;
    /** Where the session's turn is; `at` — when that was so; `pid` — the session's process, null when not known. */
    turn(
      id: string,
      state: TurnState,
      at: number,
      pid?: number | null,
      /** It ended, and work of the agent's own goes on in the background and wakes it. */
      waits?: boolean,
    ): Promise<unknown>;
    /** The session ended: its branch no longer shows it. */
    end(id: string): Promise<unknown>;
  };
  review: {
    get(hash: string): Promise<ReviewState>;
    /** What the list saw; the keeper merges it into the review. */
    seen(hash: string, update: SeenUpdate): Promise<ReviewState>;
    say(hash: string, item: string, input: SayInput): Promise<{ message: Message }>;
    /** The one accept of «Nothing differs», or that taken back: the rows as they were drawn (`Readiness.same`). */
    acceptSame(hash: string, ids: readonly string[], on: boolean): Promise<ReviewState>;
    /** What cannot be shown is marked read, or not read, by its rows (`Readiness.reads`). */
    markRead(hash: string, ids: readonly string[], on: boolean): Promise<ReviewState>;
    /** «Start over»: every accept and remark of the person is taken back; the review as it stands after. */
    startOver(hash: string): Promise<ReviewState>;
    /** One line of the «Decide» journal (src/compare/decide-log.ts), appended next to the review's draft. */
    decideLog(hash: string, line: DecideLine): Promise<{ ok: true }>;
    /** «Send back to agent»: feedback.md, state.json and the person's scenarios committed. */
    /** `updateFromMain` — «Ask the agent to update from main», `commit` — «Ask the agent to commit». */
    returnWork(
      hash: string,
      opts?: { updateFromMain?: boolean; commit?: boolean },
    ): Promise<Returned>;
    /** Who would pick up the comments of «Send back to agent»: an agent session listening, or nobody. */
    wakeState(hash: string): Promise<{ state: WakeState; agent?: AgentHere }>;
    /** The agent wrote an answer in its checkout (`twinfork reply`): the keeper reads it there now. */
    answered(hash: string): Promise<{ ok: true }>;
    /** «↩ Chat»: a session of the branch has a chat to go back to. */
    chat(hash: string): Promise<{ chat: boolean }>;
    /** Open that chat in the agent's app, on the keeper's machine. */
    openChat(hash: string): Promise<{ opened: true }>;
    /** The edit of the files of the section «Refactoring», from git. */
    code(hash: string, paths: readonly string[]): Promise<{ files: CodeFile[] }>;
    merge(hash: string, force: boolean, how: MergeAsk): Promise<MergeResult>;
    /** The reviewed work that is not committed, or null; and that work committed by Twinfork. */
    uncommitted(hash: string): Promise<{ work: UncommittedWork | null }>;
    commitWork(hash: string, of: string, message: string): Promise<{ sha: string }>;
    /** The project's folder a merge would leave on its branch (main open nowhere), or null. */
    folderKept(hash: string): Promise<{ stays: KeptFolder | null }>;
    /** That folder goes to main. */
    switchToMain(hash: string): Promise<Switched>;
    discard(hash: string): Promise<DiscardResult>;
    /**
     * «Summary»: a few sentences about the branch from what the review saw. `shown` is the hash of
     * the text the person was shown (`SummaryPreview.hash`); a review that moved on is a 409.
     */
    summary(hash: string, shown: string): Promise<{ text: string }>;
    /** What `summary` would send (the keeper's own text); asks nothing of the API. */
    summaryInput(hash: string): Promise<SummaryPreview>;
    /** The branch told as reasons, or `{reasons: null}` when nobody explained it (src/reasons/); `off` — the project's mode is off. */
    reasons(hash: string): Promise<ReasonsFile | NoTelling>;
    /** Accept a change of the branch by its keys and its parts', or take that back: the review as it stands after. */
    acceptReason(hash: string, keys: readonly string[], on: boolean): Promise<ReviewState>;
  };
  /** Where each edit shows and the search for its records (src/places/client.ts). */
  places: PlacesClient;
  branchmap: {
    get(hash: string): Promise<BranchMap>;
    /** Files a document of `side` loaded while on `path`, in the web app `app`. */
    loaded(
      hash: string,
      side: Side,
      path: string,
      urls: string[],
      app?: string,
    ): Promise<{ ok: true }>;
    /**
     * The React components a document of `side` drew while on `path`;
     * `how` — absent: on a page that was compared (`HowDrawn`); `elements` — where those it drew are written;
     * `cut` — the page is larger than is read: it drew more.
     */
    drawn(
      hash: string,
      side: Side,
      path: string,
      components: DrawnComponent[],
      app?: string,
      how?: Exclude<HowDrawn, "kept">,
      elements?: DrawnElement[],
      cut?: true,
    ): Promise<{ ok: true }>;
    /** The versions diverged on the screen (`on`), or no longer are. */
    parted(hash: string, on: boolean): Promise<{ ok: true }>;
  };
  events: {
    /**
     * Listen to the keeper's event stream (one per client, shared); the returned function stops
     * listening, and the last one to stop closes the stream.
     */
    subscribe(handlers: Partial<KeeperEvents>): () => void;
  };
}

export interface KeeperClientOptions {
  /** `http://localhost:<port>` for the CLI; empty in the browser (same origin). */
  origin?: string;
  /**
   * The portal's token, sent with every changing request (src/portal/guard.ts): the CLI reads it
   * from daemon.json; in the browser it is the page's `<meta name="twinfork-token">`.
   */
  token?: string;
  fetch?: typeof fetch;
  eventSource?: new (url: string) => EventSourceLike;
}

export function createKeeperClient(opts: KeeperClientOptions = {}): KeeperClient {
  const origin = opts.origin ?? "";
  // Looked up at call time, so a replaced global `fetch` is picked up.
  const doFetch: typeof fetch = opts.fetch ?? ((...args) => fetch(...args));

  // The keeper's client runs in Node too: the page is looked up only where there is one.
  const page = (
    globalThis as {
      document?: { querySelector(q: string): { getAttribute(n: string): string | null } | null };
    }
  ).document;
  const pageMeta = (name: string) =>
    page?.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ?? undefined;

  // The keeper of this page's repository may be started anew (a new token): the tab takes
  // the new token from the keeper's page as it did at load — but only from the keeper of the
  // repository its own page came from, and a keeper of another one (it took the port) is, for this
  // tab, none at all.
  let fresh: string | undefined;
  /** How many keepers (tokens) of the repository the tab has seen after the one that served it. */
  let epoch = 0;
  /** The repository the page came from: its `<meta>`, read once (a tab has one keeper's page). */
  let home: string | undefined | null = null;
  const homeRoot = () => {
    if (home === null) {
      const carried = pageMeta(ROOT_META);
      try {
        home = carried ? decodeURIComponent(carried) : undefined;
      } catch {
        home = undefined; // not decodable: a page that cannot tell, as one without the repository in it
      }
    }
    return home;
  };
  /** A stream broke: until the keeper is looked at again, it may be another one. */
  let suspect = false;
  /** The keeper answering is the keeper of another repository (or of none this tab knows). */
  let foreign = false;
  let looking: Promise<void> | null = null;
  const token = () => fresh ?? opts.token ?? pageMeta(TOKEN_META);

  /** How long a look at the keeper's page waits for an answer. */
  const LOOK_MS = 5000;
  /** After a page that did not answer well (not 2xx): not before this, so that requests do not ask «/» each. */
  let lookAfter = 0;
  /** Who answers at the origin now: its page says the repository and carries its token. */
  function look(again = false): Promise<void> {
    looking ??= (async () => {
      const mine = homeRoot();
      if (!mine) {
        // A page without the repository in it (an older build) cannot tell: as it was.
        suspect = false;
        return;
      }
      if (!again && Date.now() < lookAfter) return;
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), LOOK_MS);
      try {
        const res = await doFetch(`${origin}/`, {
          headers: { accept: "text/html" },
          signal: stop.signal,
        });
        if (!res.ok) {
          // Not the keeper's page: nothing to learn from it, and not again for every request — the request says.
          lookAfter = Date.now() + LOOK_MS;
          if (!foreign) suspect = false;
          return;
        }
        lookAfter = 0;
        const html = await res.text();
        const root = metaOf(html, ROOT_META);
        const t = metaOf(html, TOKEN_META);
        foreign = root !== mine || t === undefined;
        suspect = false;
        // A new token is a keeper started anew: its proxies are not there until the tab asks for the view again.
        if (!foreign && t !== token()) epoch++;
        if (!foreign) fresh = t;
      } catch {
        // nobody answers (or not in time): the request itself will say so
        if (!foreign) suspect = false;
      } finally {
        clearTimeout(timer);
      }
    })().finally(() => {
      looking = null;
    });
    return looking;
  }
  /** What the tab does with a keeper that is not its own: nothing reaches it, as with no keeper. */
  const noKeeper = () => new TypeError("Failed to fetch");

  async function raw(method: string, path: string, body?: unknown, signal?: AbortSignal) {
    if (suspect || foreign) {
      await look();
      if (foreign) throw noKeeper();
    }
    const send = (t: string | undefined) =>
      doFetch(`${origin}${path}`, {
        method,
        headers: {
          ...(body !== undefined && { "content-type": "application/json" }),
          ...(t && { [TOKEN_HEADER]: t }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    const sent = method === "GET" ? undefined : token();
    const res = await send(sent);
    // Refused: the keeper may be a new one with a new token — look, and say it again with that.
    if (res.status === 403 && method !== "GET") {
      await look();
      if (foreign) throw noKeeper();
      const now = token();
      if (now !== sent) return send(now);
    }
    return res;
  }
  /** A start's answer: a 409 with state "limit" is a question for the person, not an error. */
  async function start(path: string, body: unknown): Promise<StartResult> {
    const res = await raw("POST", path, body);
    const data = (await res.json().catch(() => ({}))) as StartResult & {
      error?: string;
      code?: string;
    };
    // 409 with state "limit" is the question; any other refusal is an error with its reason.
    if (!res.ok && !(res.status === 409 && data.state === "limit")) {
      throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), { code: data.code });
    }
    return data;
  }
  /** A successful answer's JSON; otherwise an Error with the keeper's own message. */
  async function call<T>(
    method: string,
    path: string,
    body?: unknown,
    stop?: AbortSignal,
  ): Promise<T> {
    const res = await raw(method, path, body, stop);
    const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
    if (!res.ok) {
      // A refusal's code (a merge's, say) goes with it: the caller decides by the code, not by the words.
      throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), {
        status: res.status,
        ...(data.code !== undefined && { code: data.code }),
      });
    }
    return data;
  }

  const pair = (hash: string) => `/api/pairs/${hash}`;
  /** One path report of a document (`loaded`: files it loaded, `drawn`: components it drew) to the keeper's route of that name. */
  const report = (hash: string, to: "loaded" | "drawn", body: object): Promise<{ ok: true }> =>
    call("POST", `${pair(hash)}/${to}`, body);
  const files = (hash: string) => `${pair(hash)}/scenarios`;
  const file = (hash: string, name: string) => `${files(hash)}/${encodeURIComponent(name)}`;
  const run = (hash: string, id: string) => `${pair(hash)}/replay/${id}`;

  return {
    meta: () => call("GET", "/api/meta"),
    device: () => call("GET", "/api/device"),
    mobileHint: (hash, service) =>
      call("GET", `${pair(hash)}/mobile-hint?service=${encodeURIComponent(service)}`),
    setDevice: async (choice) => {
      await call("POST", "/api/device", choice);
    },
    branches: () => call("GET", "/api/branches"),
    branchKnown: async (name) =>
      (
        await call<{ known: boolean }>(
          "GET",
          `/api/branches/known?name=${encodeURIComponent(name)}`,
        )
      ).known,
    asGuest: (hash, on) => call("POST", `${pair(hash)}/login/guest`, { on }),
    async view(hash, loginOn) {
      if (loginOn !== undefined) await call("POST", `${pair(hash)}/login`, { on: loginOn });
      const res = await raw("GET", `${pair(hash)}/view`);
      if (res.status === 409) return { state: "not-ready" };
      const body = (await res.json().catch(() => ({}))) as PairView & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      return { state: "ready", view: body };
    },
    // The action as it is — an Effect's `type` is the session's word for the controller, not the keeper's.
    observe: (hash, { act, windows, oneSided, timedOut, only, noElement }) =>
      call<ActionFindings>("POST", `${pair(hash)}/actions`, {
        act,
        windows,
        oneSided,
        ...(timedOut ? { timedOut } : {}),
        ...(only ? { only } : {}),
        ...(noElement ? { noElement } : {}),
      }),
    wrote: (hash, span) => call<WroteFact>("POST", `${pair(hash)}/wrote`, span),
    dataWas: (hash, whose, settle) =>
      call<DataFacts | null>("POST", `${pair(hash)}/data-was`, { whose, settle }),
    requests: (hash, windows) =>
      call<Record<Side, RequestFact[]>>("POST", `${pair(hash)}/requests`, { windows }),
    schema: (hash) => call<SchemaChange[]>("GET", `${pair(hash)}/schema`),
    baseTests: (hash) => call<BaseTestsReply>("GET", `${pair(hash)}/basetests`),
    baseTestsAgain: async (hash) => {
      await call("POST", `${pair(hash)}/basetests`, {});
    },
    baseTestsStop: async (hash) => {
      await call("POST", `${pair(hash)}/basetests/stop`, {});
    },
    baseTestsMode: async (hash, mode) => {
      await call("POST", `${pair(hash)}/basetests/mode`, { mode });
    },
    baseTestsAuto: async (hash, on) => {
      await call("POST", `${pair(hash)}/basetests/auto`, { on });
    },
    answers: (hash) => call("GET", `${pair(hash)}/answers`),
    setClock: async (hash, shift) => {
      await call("POST", `${pair(hash)}/clock`, { shift });
    },
    answerRule: async (hash, rule) => {
      await call("POST", `${pair(hash)}/answer-rules`, rule);
    },
    putRows: async (hash, step) => {
      await call("POST", `${pair(hash)}/data-step`, step);
    },
    allowedCommands: (hash) => call("GET", `${pair(hash)}/commands`),
    allowCommands: (hash, commands) =>
      call("POST", `${pair(hash)}/commands`, {
        commands: commands.map(({ run, cwd }) => ({ run, cwd })),
      }),
    runCommand: async (hash, side, { run, cwd }, stop) => {
      await call("POST", `${pair(hash)}/command-step`, { side, run, cwd }, stop);
    },
    serviceLogs: (hash, since) => call("POST", `${pair(hash)}/service-logs`, { since }),
    probe: (hash) => call<{ apps: ProbeApp[] }>("GET", `${pair(hash)}/probe`),
    probeSwap: async (hash, variant) => {
      await call("POST", `${pair(hash)}/probe-swap`, { variant });
    },
    noise: (hash) => call("GET", `${pair(hash)}/noise`),
    markNoise: (hash, { request, field, compare }, on) =>
      call("POST", `${pair(hash)}/noise`, { request, field, on, ...(compare ? { compare } : {}) }),
    pairs: {
      create: (req) => start("/api/pairs", { mode: "reuse", ...req }),
      start: (hash, stop) => start(`${pair(hash)}/start`, { stop }),
      stop: (hash) => call("POST", `${pair(hash)}/stop`, {}),
      remove: (hash) => call("POST", `${pair(hash)}/delete`, {}),
      retry: (hash, side, step) => call("POST", `${pair(hash)}/retry`, { side, step }),
      autoFollow: (hash, on) => call("POST", `${pair(hash)}/auto-follow`, { on }),
      savePoint: (hash, name) => call("POST", `${pair(hash)}/points`, { name }),
      resetTo: (hash, id) => call("POST", `${pair(hash)}/points/reset`, { point: id }),
      commits: (hash) => call("GET", `${pair(hash)}/commits`),
      hold: (hash, sha) => start(`${pair(hash)}/hold`, { sha }),
      openReview: (hash, now) => call("POST", `${pair(hash)}/open`, now ? { now: true } : {}),
      awaitTelling: (hash, by) => call("POST", `${pair(hash)}/awaited`, by ?? {}),
      log: async (hash, name) => (await raw("GET", `${pair(hash)}/logs/${name}`)).text(),
      logUrl: (hash, name) => `${origin}${pair(hash)}/logs/${name}`,
    },
    scenarios: {
      list: (hash) => call("GET", files(hash)),
      get: (hash, name) => call("GET", file(hash, name)),
      save: (hash, name, body) => call("PUT", file(hash, name), body),
      rename: (hash, name, to) => call("POST", `${file(hash, name)}/rename`, { to }),
      remove: (hash, name) => call("DELETE", file(hash, name)),
    },
    replay: {
      pending: (hash) => call("GET", `${pair(hash)}/replay`),
      start: (hash, items) => call("POST", `${pair(hash)}/replay`, items ? bodyOf(items) : {}),
      ack: (hash, id) => call("POST", `${run(hash, id)}/ack`, {}),
      result: (hash, id, body) => call("POST", `${run(hash, id)}/result`, body),
      cancel: (hash, id) => call("DELETE", run(hash, id)),
      async wait(hash, id, maxMs) {
        try {
          const res = await raw(
            "GET",
            `${run(hash, id)}?wait=1`,
            undefined,
            AbortSignal.timeout(maxMs),
          );
          const data = (await res.json()) as ReplayView & { error?: string };
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
          return data;
        } catch (e) {
          if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) {
            return null;
          }
          throw e;
        }
      },
    },
    ways: {
      tried: (hash) => call("GET", `${pair(hash)}/ways`),
      say: async (hash, tried) => {
        await call("POST", `${pair(hash)}/ways`, tried);
      },
    },
    sessions: {
      put: ({ id, ...rest }) => call("PUT", `/api/sessions/${encodeURIComponent(id)}`, rest),
      get: (id) => call("GET", `/api/sessions/${encodeURIComponent(id)}`),
      turn: (id, state, at, pid, waits) =>
        call("PUT", `/api/sessions/${encodeURIComponent(id)}/turn`, {
          state,
          at,
          pid,
          ...(waits ? { waits } : {}),
        }),
      end: (id) => call("DELETE", `/api/sessions/${encodeURIComponent(id)}`),
    },
    review: {
      get: (hash) => call("GET", `${pair(hash)}/review`),
      seen: (hash, update) => call("POST", `${pair(hash)}/review/seen`, update),
      say: (hash, item, input) => call("POST", `${pair(hash)}/review/say`, { item, ...input }),
      acceptSame: (hash, ids, on) => call("POST", `${pair(hash)}/review/same`, { ids, on }),
      markRead: (hash, ids, on) => call("POST", `${pair(hash)}/review/read`, { ids, on }),
      startOver: (hash) => call("POST", `${pair(hash)}/review/start-over`, {}),
      decideLog: (hash, line) => call("POST", `${pair(hash)}/review/decide-log`, line),
      wakeState: (hash) => call("GET", `${pair(hash)}/review/wake`),
      answered: (hash) => call("POST", `${pair(hash)}/review/answered`),
      chat: (hash) => call("GET", `${pair(hash)}/review/chat`),
      openChat: (hash) => call("POST", `${pair(hash)}/review/chat`, {}),
      code: (hash, paths) =>
        call(
          "GET",
          `${pair(hash)}/review/code?${paths.map((p) => `path=${encodeURIComponent(p)}`).join("&")}`,
        ),
      returnWork: (hash, opts) => call("POST", `${pair(hash)}/review/return`, { ...opts }),
      merge: (hash, force, { seen, checked, without }) =>
        call("POST", `${pair(hash)}/merge`, {
          force,
          ...(seen ? { seen } : {}),
          ...(checked?.length ? { checked } : {}),
          ...(without?.length ? { without } : {}),
        }),
      uncommitted: (hash) => call("GET", `${pair(hash)}/merge/work`),
      commitWork: (hash, of, message) => call("POST", `${pair(hash)}/merge/work`, { of, message }),
      folderKept: (hash) => call("GET", `${pair(hash)}/merge/folder`),
      switchToMain: (hash) => call("POST", `${pair(hash)}/merge/folder`, {}),
      discard: (hash) => call("POST", `${pair(hash)}/discard`, {}),
      summary: (hash, shown) => call("POST", `${pair(hash)}/summary`, { hash: shown }),
      summaryInput: (hash) => call("GET", `${pair(hash)}/summary/input`),
      reasons: (hash) => call("GET", `${pair(hash)}/reasons`),
      acceptReason: (hash, keys, on) => call("POST", `${pair(hash)}/reasons/accept`, { keys, on }),
    },
    places: placesClient(call),
    branchmap: {
      get: (hash) => call("GET", `${pair(hash)}/branchmap`),
      loaded: (hash, side, path, urls, app) => report(hash, "loaded", { side, path, urls, app }),
      drawn: (hash, side, path, components, app, how, elements, cut) =>
        report(hash, "drawn", { side, path, components, elements, app, how, cut }),
      parted: (hash, on) => call("POST", `${pair(hash)}/parted`, { on }),
    },
    events: sharedEvents(
      () => {
        const Source =
          opts.eventSource ??
          (globalThis as unknown as { EventSource: new (url: string) => EventSourceLike })
            .EventSource;
        return new Source(`${origin}/api/events`);
      },
      {
        broke: () => {
          suspect = true;
        },
        // The stream is back: whose keeper is it? The new token comes with the answer.
        back: async () => {
          try {
            await look(true);
          } catch {
            return false; // could not be told whose it is: not heard, and held events do not wait for it
          }
          return !foreign;
        },
        epoch: () => epoch,
      },
    ),
  };
}

const NAMED = [
  "pairs",
  "pair",
  "removed",
  "replay",
  "review",
  "branchmap",
  "scenarios",
  "reasons",
  "sessions",
  "places",
] as const;

/**
 * One stream per client, whoever listens (a browser keeps 6 HTTP/1.1
 * connections per host, and a stream per listener took three of them per compare tab. The first
 * subscriber opens it, the last one to leave closes it. Each subscriber hears it as if the stream
 * were its own: one that comes after it opened hears the opening and the pairs as they are now
 * (the stream's `pairs` kept up by `pair` and `removed`) — what the server sends a new stream.
 */
function sharedEvents(
  connect: () => EventSourceLike,
  keeper: { broke(): void; back(): Promise<boolean>; epoch(): number },
): KeeperClient["events"] {
  const listeners = new Set<Partial<KeeperEvents>>();
  let stream: { es: EventSourceLike; opened: boolean; pairs: Pair[] | null } | null = null;
  const start = () => {
    const s = { es: connect(), opened: false, pairs: null as Pair[] | null };
    /**
     * The stream came back after a break: what it says is heard after the keeper is looked at —
     * held meanwhile (`held`); of a keeper of another repository nothing is heard (`ours`). The opening says
     * whether it is a keeper started anew since the stream was last heard.
     */
    let held: Array<() => void> | null = null;
    let ours = true;
    let seen = keeper.epoch();
    const hear = (go: () => void) => {
      if (held) held.push(go);
      else if (ours) go();
    };
    for (const name of NAMED) {
      s.es.addEventListener(name, (e) => {
        const data: unknown = JSON.parse(e.data ?? "null");
        hear(() => {
          s.pairs = keptPairs(s.pairs, name, data);
          for (const h of [...listeners]) (h[name] as ((d: unknown) => void) | undefined)?.(data);
        });
      });
    }
    s.es.addEventListener("error", () => keeper.broke());
    s.es.addEventListener("open", () => {
      const again = s.opened;
      s.opened = true;
      if (!again) {
        for (const h of [...listeners]) h.open?.(false);
        return;
      }
      held = [];
      void keeper.back().then((ok) => {
        const waiting = held ?? [];
        held = null;
        ours = ok;
        if (!ok) return;
        const restarted = keeper.epoch() !== seen;
        seen = keeper.epoch();
        for (const h of [...listeners]) h.open?.(restarted);
        for (const go of waiting) go();
      });
    });
    return s;
  };
  return {
    subscribe(handlers) {
      // Its own entry: the same handlers subscribed twice are two subscribers.
      const mine = { ...handlers };
      listeners.add(mine);
      stream ??= start();
      const s = stream;
      if (s.opened || s.pairs) {
        queueMicrotask(() => {
          if (!listeners.has(mine)) return;
          if (s.opened) mine.open?.();
          if (s.pairs) mine.pairs?.(s.pairs);
        });
      }
      return () => {
        if (!listeners.delete(mine) || listeners.size) return;
        stream?.es.close();
        stream = null;
      };
    },
  };
}

/** The pairs as the stream has them after event `name`; null until its first `pairs`. */
function keptPairs(list: Pair[] | null, name: string, data: unknown): Pair[] | null {
  if (name === "pairs") return data as Pair[];
  if (!list) return list;
  if (name === "pair") {
    const p = data as Pair;
    return list.some((x) => x.hash === p.hash)
      ? list.map((x) => (x.hash === p.hash ? p : x))
      : [...list, p];
  }
  if (name === "removed") return list.filter((x) => x.hash !== (data as { hash: string }).hash);
  return list;
}

/** The keeper this page talks to. */
export const keeper: KeeperClient = createKeeperClient();
