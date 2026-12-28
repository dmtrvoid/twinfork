// The live compare screen: an adapter around CompareSession (src/compare/session.ts), which
// makes every decision. Here only transport and time: the pair's view from the keeper (through
// the injected keeper client — a fake one in tests), postMessage to and from the two iframes,
// the auto-hide timer, the lens geometry.
// Messages are accepted only from the two proxy origins of the selected app; the side is
// decided by the origin, never by what the message says about itself, and what a message may do
// by src/compare/inbound.ts (none decides: the branch's code can post them too).

import type { SchemaChange, Windows } from "../../../backend/types.js";
import type { BaseTestsReply, TestsMode } from "../../../basetests/types.js";
import type { BranchMap } from "../../../branchmap/types.js";
import type { Anchor } from "../../../compare/anchor.js";
import {
  type AnsweringEvent,
  answering,
  canPlay,
  framesBehind,
  pageApps,
  pairEvent,
  unavailable,
  unavailableSides,
} from "../../../compare/answering.js";
import type { ChangesTold } from "../../../compare/change-numbers.js";
import type { EditRow } from "../../../compare/edit-rows.js";
import type { Command } from "../../../compare/engine.js";
import type { PointedGroup } from "../../../compare/highlight.js";
import { type FrameIntent, frameIntent, isLastWord } from "../../../compare/inbound.js";
import { MIRROR_TIMING_GLOBAL, type MirrorTimingGlobal } from "../../../compare/mirror-timing.js";
import type { Effect, LogsAsk } from "../../../compare/observation.js";
import { type PartsAsked, partOf } from "../../../compare/parts-here.js";
import {
  type AgentMessage,
  type DecisionKey,
  isWire,
  type PortalMessage,
} from "../../../compare/protocol.js";
import type { PlayItem } from "../../../compare/replay.js";
import { pickedEdit, pickedEntry, wordsGoTo } from "../../../compare/rows.js";
import {
  SELF_CHECK_GLOBAL,
  SELF_CHECK_WROTE,
  type SelfCheckGlobal,
  type SelfCheckWroteGlobal,
} from "../../../compare/self-check.js";
import { CompareSession } from "../../../compare/session.js";
import { closedPage } from "../../../compare/sign-in.js";
import { sayAlong } from "../../../compare/step-cause.js";
import { dateShift, isKeeperStep } from "../../../compare/steps.js";
import type { UncoverAsk } from "../../../compare/uncover.js";
import type { PairView } from "../../../compare/view.js";
import type { NoisyField } from "../../../data/types.js";
import type { PressStep } from "../../../places/press.js";
import type { MergeAsk, SayInput, SeenUpdate } from "../../../review/types.js";
import type { RoundKind } from "../../../round/slice.js";
import { EDIT_WORDS } from "../../../text/edit-words.js";
import { READ_ONLY_HINT } from "../../../text/older-words.js";
import { GATE } from "../../../text/pile-words.js";
import type { PanelPlace } from "../../../text/review-words.js";
import {
  AGENT_STOPPED_AFTER_MS,
  AUTO_HIDE_MS,
  RETRY_VIEW_MS,
  WAIT_VIEW_MS,
} from "../../../text/rules.js";
import { PAUSED_ACCEPT_HINT } from "../../../text/unavailable-words.js";
import { type Pair, reviewedCommit, SIDES, type Side, seededPoint } from "../../../types.js";
import { type AgentHere, type KeeperClient, keeper, type ReviewState } from "../../keeper.js";
import { marks } from "../lib/remembered";
import { modalLayerOpen } from "../shell/layers";
import { openChange } from "./auto-lens";
import { DataProbe } from "./data-probe";
import { DecideJournal } from "./decide-journal";
import { aroundOf, takeWay, wayOf } from "./edit-way";
import { FreshPlay } from "./fresh-play";
import { HandSignInFlow } from "./hand-sign-in";
import { keyPressed } from "./key-hint";
import { navigate } from "./keys";
import { onSnapSend, snapped } from "./lens-snap";
import { blockRowOf, nextToDecide, rowOfEdit } from "./main-act";
import {
  type ChangeCodeOf,
  type CompareStore,
  canAccept,
  canDecide,
  composerActions,
  initialState,
  type LoadPart,
  openCodeAction,
  openFileAction,
  pointAt,
  type Sheet,
  simpleStore,
} from "./model";
import { withoutEdits } from "./older-review";
import { changeDecided, isTold, openChangeNow, partHandsNow } from "./panel/reason-mode";
import { type PlaceSearch, placeSearch } from "./place-search";
import { placesOfEdit } from "./places-view";
import { editsOf, Opening, pageCompared } from "./review/state";
import { unseenOf } from "./review/unseen";
import { comparingNow } from "./screenSays";
import { selfCheckSnap } from "./self-check-snap";
import { closeSiteHint, onSiteHint, showSiteHint, siteHint, siteUsed } from "./site-hint";
import { setStandRect } from "./stand-rect";

/** A turn past its moment is no longer said to run (`AgentTurn.until`). */
const claimedNow = (agent: AgentHere): AgentHere => {
  if (!agent.turn || agent.turn.until > Date.now()) return agent;
  const { turn: _over, ...rest } = agent;
  return rest;
};

/** The branch commit a screen stands on: a snapshot's is the commit it was taken on; none known — no claim. */
const shownCommit = (pair: Pair | null): string | undefined =>
  pair ? reviewedCommit(pair) : undefined;

/** How often the tests of base are read again while they run, and how many times before a state comes. */
const TESTS_POLL_MS = 1500;
const TESTS_POLLS = 40;
/** The session's clock: run timeouts, landings, entries missing past their grace. */
const POLL_MS = 250;
/** The search of a record waits this long after the person's last act: their next one may follow. */
const ACT_QUIET_MS = 2000;
/** How long an item chosen while the first web app comes on screen waits for it. */
const ARRIVE_MS = 10_000;
/** What a version says of the person acting on its page — a click, a key, a scroll, a pointer, a move to another page. */
const PERSON_ACTS: ReadonlySet<string> = new Set([
  "action",
  "step",
  "scroll",
  "nav",
  "cursor",
  "caret",
  "focused",
]);

/** …and of their doing something that may write to its data. */
const PERSON_WRITES: ReadonlySet<string> = new Set(["action", "step", "echo"]);

/** The reviews the person signed in to by hand: the browser keeps that sign-in longer than this page lives. */
const handSigned = marks("twinfork.signed-by-hand:", "yes");

// The iframes register here (Stage renders them, the controller talks to them).
const frames: Record<Side, HTMLIFrameElement | null> = { base: null, branch: null };
/** Who hears a frame finish loading a document (the live controller, while attached). */
const loadListeners = new Set<(side: Side) => void>();
const hooked = new WeakSet<HTMLIFrameElement>();
/** The scale each frame is drawn at (1 — as it is). */
const zooms: Record<Side, { k: number; pan?: true }> = { base: { k: 1 }, branch: { k: 1 } };
/** Where the item panel is (`setPanelPlace`). */
let panelPlace: PanelPlace = "right";
/** The versions are on a touch screen (`setTouchScreen`). */
let touchScreen = false;
/** Posts a frame its scale; the live controller sets it. */
let sendZoom: ((side: Side) => void) | null = null;
/** The stage draws a frame at scale `k`: its page keeps the overlay at the same size on screen. */
/** The scale a version's page is drawn at now (the view's, or its crop's in the lens). */
export const frameZoomOf = (side: Side): number => zooms[side].k;
export function setFrameZoom(side: Side, k: number, pan = false) {
  const next = { k: Math.round(k * 1000) / 1000, ...(pan ? { pan: true as const } : {}) };
  if (JSON.stringify(zooms[side]) === JSON.stringify(next)) return;
  zooms[side] = next;
  sendZoom?.(side);
}
/** Who moves the view when a frame asks (ZoomParts.tsx registers it while the stage is drawn). */
let frameView: ((side: Side, ask: Extract<FrameIntent, { kind: "view" }>) => void) | null = null;
export function onFrameView(fn: typeof frameView) {
  frameView = fn;
}
/** The item panel stands here: the callout in the pages points to it. */
export function setPanelPlace(at: PanelPlace) {
  if (at === panelPlace) return;
  panelPlace = at;
  for (const side of SIDES) sendZoom?.(side);
}
/** The versions are drawn on a phone's or a tablet's screen: their pages show a finger, not a mouse. */
export function setTouchScreen(on: boolean) {
  if (on === touchScreen) return;
  touchScreen = on;
  for (const side of SIDES) sendZoom?.(side);
}
/** Base's page opened once more out of sight (`SessionState.look`): the one frame `look` is heard from. */
let lookFrame: HTMLIFrameElement | null = null;
export function registerLookFrame(el: HTMLIFrameElement | null) {
  lookFrame = el;
}
/** The branch's probe frame (src/portal/app/compare/data-probe.ts): the one frame `data-look` is heard from. */
let dataFrame: HTMLIFrameElement | null = null;
export function registerDataFrame(el: HTMLIFrameElement | null) {
  dataFrame = el;
}
const dataFrameWindow = () => dataFrame?.contentWindow ?? null;
/** The probe frame loaded: the screen's probe gives it the steps (set while a screen is up). */
let onDataLoaded = () => {};
export const dataFrameLoaded = () => onDataLoaded();
export function registerFrame(side: Side, el: HTMLIFrameElement | null) {
  frames[side] = el;
  if (!el || hooked.has(el)) return;
  hooked.add(el);
  // Each document the frame loads, link clicks inside it included; a frame replaced since is not heard.
  el.addEventListener("load", () => {
    if (frames[side] === el) for (const fn of loadListeners) fn(side);
  });
}

/** `loginOn`: the versions open signed in with the test user (false — anonymous). */
export function createCompareController(
  hash: string,
  keeperClient: KeeperClient = keeper,
  loginOn = true,
): CompareStore {
  const session = new CompareSession();
  let hideTimer = 0;
  let showTimer = 0;
  let pollTimer = 0;
  let retryTimer = 0;
  /** To the moment the agent's turn on screen is no longer claimed (`AgentTurn.until`). */
  let turnTimer = 0;
  /** The next read of the tests' state while its run goes (a run takes seconds to minutes; the keeper pushes nothing). */
  let testsTimer = 0;
  /** Between attach and dispose: the screen is up. */
  let live = false;
  /** When the pair the list was found on was made (`Pair.createdAt`); undefined — not heard yet. */
  let pairRun: number | undefined;
  /** False from a reopening of the stream until its list of pairs: the pair may be another run. */
  let runChecked = true;
  /** The keeper was started anew while the screen was open; the view is read again once the pair is up. */
  let keeperRestarted = false;
  let load: () => Promise<void> = async () => {};
  let tick: () => void = () => {};
  let readPlaces: () => Promise<void> = async () => {};
  let refresh = () => {};
  let frameLoaded: (side: Side) => void = () => {};
  let onMessage: (e: MessageEvent) => void = () => {};
  let unsubscribe: () => void = () => {};
  let hintGone: (() => void) | null = null;
  let listen: () => () => void = () => () => {};
  let disposeProbe: () => void = () => {};
  /** A way being prepared (fresh-play.ts) is not to be played any more. */
  let dropPlay: () => void = () => {};
  /** The window the person signs in in is closed with the screen. */
  let dropSigning: () => void = () => {};
  /** The search of a record an edit shows on (place-search.ts): made as the screen comes up, it needs the page. */
  let searcher: PlaceSearch | null = null;
  /** When the person last acted in a version or on the screen: the search waits that long after. */
  let actedAt = 0;
  const acted = () => {
    actedAt = Date.now();
    searcher?.yield();
  };

  const store = simpleStore(initialState(), (set, get) => {
    const app = () => get().view?.apps.find((a) => a.service === get().app) ?? null;
    /** The pair's schema diff as last read: it is the databases', whatever app or mode is on screen. */
    let schema: SchemaChange[] | null = null;
    /** The tests of base as last read — its items stay with the list as the schema's do. */
    let baseTests: BaseTestsReply | null = null;
    let testsPolls = 0;
    /**
     * The list starts anew on `path` in `app` (another app, another login mode): the schema items
     * stay — `/schema` is read once per view.
     */
    const resetList = (path: string, service: string | null, anew = false) => {
      const lifted = anew ? session.startOver(path, service) : session.reset(path, service);
      if (lifted.length) run(lifted);
      if (schema) session.setSchema(schema);
      if (baseTests) session.setBaseTests(baseTests);
      opening.unfollow();
      // Where the old list was going is no business of the new one.
      wanted = null;
    };
    /** The review opens on its first item nobody has looked at (review/state.ts, Opening). */
    const opening = new Opening();
    /** Do both versions answer on the pair as it is now (a scenario run waits for it). */
    const answered = (e: AnsweringEvent) => {
      set({ answering: answering(get().answering, e) });
      checkAnswering();
    };
    /**
     * Which versions do not answer now, and why; the session holds the list still while
     * any does not. A version that has just gone silent: what its proxy gave its page is asked once.
     */
    const checkAnswering = () => {
      const now = unavailable(get().answering, Date.now());
      const was = get().unavailable;
      if (JSON.stringify(now) === JSON.stringify(was)) return;
      set({ unavailable: now });
      run(session.setPaused(unavailableSides(now)));
      if (SIDES.some((s) => now[s]?.why === "silent" && was[s]?.why !== "silent"))
        void readAnswers();
    };
    const readAnswers = async () => {
      const service = get().app;
      const all = await keeperClient.answers(hash).catch(() => null);
      if (!all || !service) return;
      set({ answers: { base: all.base[service] ?? null, branch: all.branch[service] ?? null } });
    };
    /** The sign-in the browser keeps for this review is of the test user the config names, or of none. */
    const handKey = () => `${hash}:${get().view?.login?.user ?? ""}`;
    const byHand = (on: boolean) => {
      if (on) handSigned.set(handKey());
      else handSigned.drop(handKey());
      set({ signedByHand: on });
    };
    /** While a play is prepared (fresh-play.ts) whatever loads the frames opens them as on a first visit, on this page. */
    let emptied: string | null = null;
    /** The stage makes both frames anew on a new count (stage.tsx), opened where the screen is now or, `at`, as on a first visit. */
    const nextLoad = (at = emptied) => {
      const load = get().frameLoads + 1;
      return { frameLoads: load, ...(at === null ? {} : { firstVisit: { load, at } }) };
    };
    /** Who the frames open as from their next load on, said to the keeper after the view was read; null — as the view says. */
    let opensAs: PairView["login"] = null;
    /** The view the next load of the frames goes by. */
    const nextView = (view: PairView): PairView => {
      const login = opensAs ?? view.login;
      opensAs = null;
      return { ...view, login };
    };
    /** The frames load anew from the view: their hellos count from here. */
    const framesAnew = (type: "frames" | "again" = "frames") => {
      const sha = get().view?.sides.branch?.sha;
      if (sha) answered({ type, sha });
    };

    /** A write to the review on an older commit is refused here, the keeper is not asked (`canDecide`). */
    const decides = () => {
      if (!canDecide(get())) throw new Error(READ_ONLY_HINT);
    };

    /**
     * The tab tells the keeper the branch commit whose page it compared
     * (`SeenUpdate.opened`) — the going round of that commit is opened by the person. Told until the keeper's review
     * says its going round of the commit is opened; asked once per look (`asked`: the frames' load, the commit, the
     * round as the keeper last said it) — a round anew on a commit told before (the branch back on it) is a new look,
     * and an answer without the stamp (the pair went to an older commit meanwhile) is asked again at the next one.
     * `flying` — the updates on their way: the commit is told with none in flight, so the round has what the list found
     * when it counts as opened.
     */
    let asked: string | null = null;
    let flying = 0;
    /**
     * Autonomous: the person looks at the tab — a page compared in a hidden tab is
     * no look; told once it is shown again (the clock's next run). No document (the controller's tests): shown.
     */
    const shown = () => typeof document === "undefined" || document.visibilityState === "visible";
    /** What to tell now: the frames are of the pair as it is (both said hello) and the page in front is compared. */
    const openedNow = (): { sha: string; look: string } | null => {
      const s = get();
      const sha = s.answering.frames?.sha;
      if (!sha || flying || !shown()) return null;
      const going = s.review?.review.rounds.at(-1);
      if (going?.branch === sha && going.openedAt) return null;
      const look = `${s.frameLoads}␟${sha}␟${going?.n ?? 0}`;
      // The same error from both versions is a page reached, nothing on it was compared (the screen's opening
      // still waits for a page, `pageCompared`: it goes on to the round's first item from there).
      // While the versions are diverged nothing on screen is compared.
      if (
        look === asked ||
        !canPlay(s.answering) ||
        !pageCompared(s) ||
        s.diff.state === "both-error" ||
        s.diverged
      )
        return null;
      return { sha, look };
    };
    /** What the list found (`seen`) and the commit compared (`opened`), in one update; its answer settles both. */
    const tell = async (seen: SeenUpdate | null, opened: { sha: string; look: string } | null) => {
      flying++;
      let taken = false;
      try {
        // A fake client's method that is not faked throws at once: inside `try`, not lost.
        await keeperClient.review.seen(hash, {
          ...seen,
          ...(opened ? { opened: opened.sha } : {}),
        });
        taken = true;
      } catch {
        if (seen) session.seenFailed(seen);
      } finally {
        flying--;
      }
      if (!taken) return;
      if (seen) session.seenSent(seen);
      // Whether the round is opened now is the keeper's review to say (its event follows the stamp).
      if (opened) asked = opened.look;
      // An entry the list dropped while this update flew is let go now, not at some later snapshot.
      run([]);
    };

    /** A message for `side`'s agent, now. */
    const post = (side: Side, msg: PortalMessage) => {
      const a = app();
      const w = frames[side]?.contentWindow;
      if (w && a) w.postMessage({ twinfork: 1, pair: hash, side, ...msg }, a[side]);
    };
    /**
     * Per version: what its agent still waits to hear behind a scenario's answer rule on its way to the keeper; null —
     * nothing, a message goes at once.
     */
    const held: Record<Side, Promise<void> | null> = { base: null, branch: null };
    /** The scenario's commands the keeper runs now, by their acts: left once the walk that asked for one waits for it no more. */
    const commands = new Map<number, AbortController>();
    const leaveCommands = () => {
      for (const [act, stop] of commands) if (!session.awaits(act)) stop.abort();
    };
    /**
     * A scenario's answer step, and its rows of data, are done by the portal itself — the keeper's route under the token, never the
     * page (its code is the branch's) — and its agent hears the step once the rule holds; what comes for that version
     * after it waits its turn. A refusal fails the step there, in the keeper's words. Only the player makes such a step:
     * a frame's own step of that kind is heard by nobody (src/compare/inbound.ts).
     */
    const deliver = (side: Side, msg: PortalMessage) => {
      const step = msg.type === "perform" && isKeeperStep(msg.step) ? msg.step : null;
      if (!step && !held[side]) return post(side, msg);
      const turn: Promise<void> = (held[side] ?? Promise.resolve()).then(async () => {
        if (msg.type !== "perform" || !step) return post(side, msg);
        try {
          if (step.type === "data")
            await keeperClient.putRows(hash, { side, table: step.table, rows: step.rows });
          else if (step.type === "command") {
            // The walk was stopped while the version was at what came before it.
            if (!session.awaits(msg.act)) return;
            const stop = new AbortController();
            commands.set(msg.act, stop);
            await keeperClient
              .runCommand(hash, side, step, stop.signal)
              .finally(() => commands.delete(msg.act));
          } else if (step.type === "date")
            await keeperClient.setClock(hash, dateShift(step.date, Date.now()));
          else
            await keeperClient.answerRule(hash, {
              method: (step.method ?? "GET").toUpperCase(),
              path: step.path,
              state: step.state,
            });
        } catch (e) {
          const what = {
            data: "the portal did not put the rows",
            date: "the portal did not set the date",
            answer: "the portal did not set the answer",
            command: `the command did not run through in ${side}`,
          }[step.type];
          const detail = `${what} (${(e as Error).message})`;
          return run(
            session.onAgent(side, {
              type: "performed",
              act: msg.act,
              ok: false,
              reason: "rejected",
              detail,
            }),
          );
        }
        post(side, msg);
      });
      held[side] = turn;
      void turn.finally(() => {
        if (held[side] === turn) held[side] = null;
      });
    };

    /** The branch's probe of a data file the branch changed (made below, once `run` is). */
    let probe: DataProbe | null = null;

    /**
     * While the versions are diverged no page becomes seen. The
     * keeper is told when it starts and ends (`parted`: the requests of that time are not heard), and the documents' reports
     * of what they loaded and drew wait here (`pending`). Ended by a new document in both versions («Reload both»: the pages
     * opened again) — the reports of those documents go; ended by aligning, by a click — none: the page counts once opened
     * again. `helloAt` — when each version's document said hello.
     */
    const parting = {
      on: false,
      since: 0,
      helloAt: { base: 0, branch: 0 } as Record<Side, number>,
      pending: [] as Array<{ side: Side; doc: number; send: () => Promise<unknown> }>,
    };
    const syncParted = () => {
      const on = session.state.diverged !== null;
      if (on === parting.on) return;
      parting.on = on;
      void keeperClient.branchmap.parted(hash, on).catch(() => {});
      if (on) {
        parting.since = Date.now();
        return;
      }
      const reloaded = SIDES.every((side) => parting.helloAt[side] > parting.since);
      const held = parting.pending;
      parting.pending = [];
      if (!reloaded) return;
      for (const r of held) if (r.doc === parting.helloAt[r.side]) void r.send().catch(() => {});
    };

    /** A document's report of its page to the keeper; the versions diverged — it waits for how that ends (`syncParted`). */
    const report = (side: Side, send: () => Promise<unknown>) => {
      if (parting.on) parting.pending.push({ side, doc: parting.helloAt[side], send });
      else void send().catch(() => {});
    };

    /**
     * What the documents drew, until the versions have caught up with each other: a version that did the person's click draws
     * the next screen before the other is there, and «the same in both» would be said of a page nobody compared.
     */
    /** The open change whose place is followed on the branch's page (`tellChanges`), as one word. */
    let standsFor = "null";
    let drew: Array<{ side: Side; app?: string; said: Extract<FrameIntent, { kind: "drawn" }> }> =
      [];
    const tellDrawn = () => {
      if (!drew.length || session.catchingUp || get().diff.state === "loading") return;
      const told = drew;
      drew = [];
      for (const { side, app, said } of told) {
        const { path, components, elements = [], passing, cut } = said;
        // Told of a page the person has left meanwhile: what it was beside is not known any more.
        const parts =
          passing || path !== get().path
            ? [{ how: "passing" as const, components, elements }]
            : session.howDrawn(side, { components, elements });
        for (const { how, ...of } of parts)
          report(side, () =>
            keeperClient.branchmap.drawn(
              hash,
              side,
              path,
              [...of.components],
              app,
              how === "kept" ? undefined : how,
              of.elements.length ? [...of.elements] : undefined,
              cut,
            ),
          );
      }
    };

    /** The edit told to the keeper as looked at where the buttons led (`PressedWay.by`): once a landing. */
    let arrived: string | null = null;
    const tellLanded = () => {
      const { landed } = get();
      if (landed === arrived) return;
      const by = landed ? placesOfEdit(get().places, landed)?.way?.by : undefined;
      // The words came on a page out of sight; they count once they are on this one.
      if (by?.how === "words" && !session.showsNew(by.words)) return;
      arrived = landed;
      if (landed && by) void keeperClient.places.arrived(hash, landed).catch(() => {});
    };

    /** Ways played from the data the review began with; made below, once `run` is. */
    let fresh: FreshPlay;
    /** Carry out the session's commands and mirror its state into the screen's store. */
    const run = (cmds: Command[]) => {
      for (const { side, msg } of cmds) deliver(side, msg);
      leaveCommands();
      const switched = session.state.top !== get().top;
      set(session.state);
      fresh.tick();
      // A guest who signs in on a page made to be seen by one is signed out again with it.
      if (session.signedByHand && !get().view?.login?.guest && !handSigned.has(handKey()))
        byHand(true);
      syncParted();
      tellDrawn();
      tellLanded();
      // Backend observation of finished actions: the keeper compares their requests and queries.
      for (const e of session.drainEffects()) void observe(e);
      const logs = session.drainLogsAsk();
      if (logs) void readLogs(logs);
      // A document no observed action led to — its requests are read now.
      const ask = session.drainRequestsAsk();
      if (ask) void readRequests(ask);
      // What the list found or lost goes into the review both tabs share — of the pair it was found
      // on: not while the pair is removed, nor after a break of the stream until the list of pairs
      // says it is still that pair (a new one of the same branch resets the list, `pairChanged`).
      const silent = get().removed || !runChecked || !canDecide(get());
      const seen = silent ? null : session.drainSeen();
      const opened = silent ? null : openedNow();
      // Only the keeper's answer says it has it; a lost update goes again with the next run.
      if (seen || opened) void tell(seen, opened);
      // A version switch hid the marks: bring them back after a beat (a newer switch restarts it).
      if (switched) {
        clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => run(session.showMarks()), AUTO_HIDE_MS);
      }
      // The show of a change counts in tenths of a second, the clock's beat is longer: it is asked when the show needs it.
      clearTimeout(showTimer);
      const wakes = live ? session.wakesAt : null;
      if (wakes !== null)
        showTimer = window.setTimeout(() => run(session.poll()), Math.max(0, wakes - Date.now()));
      openOnFirst();
      goWanted();
      lookAtLed();
      probe?.tick();
      // As a guest, on data without the user, a record looked for is not where the person will be shown it.
      if (!get().view?.login?.guest) searcher?.tick();
    };
    fresh = new FreshPlay({
      get,
      set,
      subscribe: (fn) => store.subscribe(fn),
      // What a sign-in writes is no entry of the person's: the agent's own is not either.
      writer: () => (get().handSignIn ? "nobody" : session.writer),
      stops: () => session.stops,
      dataWas: (whose, settle) => keeperClient.dataWas(hash, whose, settle),
      resetTo: (point) => keeperClient.pairs.resetTo(hash, point),
      signedByHand: () => handSigned.has(handKey()),
      empties: () => session.signsInAgain && !handSigned.has(handKey()),
      emptying: (at) => {
        emptied = at;
      },
      guest: () => !!get().view?.login?.guest,
      canBeGuest: () => loginOn && !!get().view?.login,
      openAs: async (guest) => {
        const login = get().view?.login;
        await keeperClient.asGuest(hash, guest);
        if (!login) return;
        const { user, path } = login;
        opensAs = { user, path, on: !guest && loginOn, ...(guest ? { guest: true as const } : {}) };
        session.openedAnother();
      },
      loadAnew: () => {
        const { view } = get();
        set({ ...(view ? { view: nextView(view) } : {}), ...nextLoad() });
        framesAnew("again");
        run(session.leaveShow());
      },
      stop: () => run(session.stopRun()),
      play: (items, mode, opened) => run(session.playScenarios(items, mode, false, opened)),
    });
    dropPlay = () => fresh.drop();
    const signing = new HandSignInFlow({
      set: (handSignIn) => {
        set({ handSignIn });
        fresh.tick();
      },
      tell: deliver,
      open: (url) => window.open(url, "_blank", "popup,width=960,height=720"),
      done: (behind) => {
        const { selection } = get();
        byHand(true);
        session.signedInMyself();
        resetList(behind, get().app);
        set({ ...nextLoad(), handSigned: get().handSigned + 1 });
        framesAnew("again");
        // What was in hand was out of reach: it is gone to once its page is here.
        wanted = selection?.uid ?? null;
        run([]);
      },
    });
    dropSigning = () => signing.cancel();
    probe = new DataProbe({
      hash,
      service: () => get().app ?? undefined,
      probe: (h) => keeperClient.probe(h),
      probeSwap: (h, v) => keeperClient.probeSwap(h, v),
      target: () => (get().removed ? null : session.dataTarget()),
      heard: (key, deps) => run(session.heardData(key, deps)),
      frameWindow: dataFrameWindow,
    });
    onDataLoaded = () => probe?.loaded();
    disposeProbe = () => {
      probe?.dispose();
      onDataLoaded = () => {};
    };

    /** The item to go to once its app is on screen and compared; the person's next choice takes its place. */
    let wanted: string | null = null;
    /**
     * The screen opened on another web app by itself, and its page is not here yet: its frames answer no step. An item the person
     * chooses meanwhile waits for it — until this moment, and no longer than a version that draws nothing takes to say so.
     */
    let arriving: number | null = null;
    /** The pair as it is viewed has that web app. */
    const hasApp = (service: string) => !!get().view?.apps.some((a) => a.service === service);
    /** An item of another web app: that app comes on screen first, then the way to the item. */
    const goTo = (uid: string | null, here: () => Command[]) => {
      const away = session.elsewhere(uid);
      wanted = null;
      const goes = !!away && hasApp(away.app);
      if (goes) actions.setApp(away.app, away.path);
      if (goes || (uid !== null && arriving !== null)) wanted = uid;
      else run(here());
    };
    const goStep = (d: 1 | -1) => {
      const next = session.stepTarget(d);
      goTo(next?.kind === "entry" ? next.uid : null, () => session.step(d));
      leadOn();
    };

    /**
     * The edit whose way was taken as it was chosen, and the page it leads to: once the page shows it, it is looked at there. `tab` —
     * the page's other tab was opened for it too.
     */
    let led: { uid: string; page: string; tab: boolean } | null = null;
    /** The edit in hand with no difference of it to look at; null — another thing is, or it is looked at already. */
    const unseenInHand = () => {
      const s = get();
      const uid = pickedEdit(s.selection);
      return (!pickedEntry(s.selection) && uid && rowOfEdit(s, uid)) || null;
    };
    /** Choosing an edit is going to look at it: nothing of it on screen — its way is taken, whichever input chose it. */
    const leadOn = () => {
      led = null;
      const row = unseenInHand();
      const s = get();
      // A row of a block is there to be read: no page has it, and none is opened for it.
      const there = row && !row.here && !blockRowOf(s.review, row.uid);
      const way = there ? wayOf(row, aroundOf(s)) : null;
      // While the person records their own way, or the versions cannot play a step, nothing takes the page from them.
      if (s.recording || !canPlay(s.answering)) return;
      if (!row || !takeWay(row.uid, way, s.path, actions)) return;
      // Another web app comes on screen first, its list anew: the edit is taken in hand again once its page is compared.
      if (way?.kind === "page" && way.app) wanted = row.uid;
      else
        led = {
          uid: row.uid,
          page: way?.kind === "page" ? way.page : way?.kind === "pressed" ? way.way.path : s.path,
          tab: way?.kind === "state",
        };
    };
    /**
     * Its page came and shows it: the edit is looked at by that difference, as one chosen there is. Its page came and does not, and
     * its tab is known now: the way goes on, as it does for one chosen on this page.
     */
    const lookAtLed = () => {
      if (led === null) return;
      const row = unseenInHand();
      const s = get();
      if (row?.uid !== led.uid) led = null;
      else if (row.here) {
        led = null;
        run(session.select(row.uid));
      } else if (!led.tab && s.path === led.page && unseenOf(s, row.uid) === "unseen") {
        const way = wayOf(row, aroundOf(s));
        if (way?.kind !== "state" || s.recording || !canPlay(s.answering)) return;
        led.tab = true;
        takeWay(row.uid, way, s.path, actions);
      }
    };
    const goWanted = () => {
      const s = get();
      const here = canPlay(s.answering) && pageCompared(s);
      if (wanted === null) {
        if (here) arriving = null;
        return;
      }
      // Nothing more will come of the app the screen opened on: the choice is taken all the same, it is not lost.
      const undrawn = s.diff.state === "not-drawn" || s.diff.state === "login-failed";
      const gaveUp =
        arriving !== null && ((canPlay(s.answering) && undrawn) || Date.now() >= arriving);
      if (!here && !gaveUp) return;
      arriving = null;
      const uid = wanted;
      wanted = null;
      run(session.select(uid));
      led = { uid, page: get().path, tab: false };
    };

    const openOnFirst = () => {
      // A branch told as reasons opens on its first change, not on an item of the list (panel/open-change.tsx).
      if (isTold(hash)) return;
      // The person chose an item already: it waits for its app, and the opening does not choose over it.
      if (wanted !== null) return;
      // Not from under the person's hands: a dialog opened or a field filled meanwhile keeps the page.
      const leads = (row: EditRow) =>
        session.asLoaded() && wayOf(row, aroundOf(get()))?.kind === "page";
      const step = opening.next({ ...get(), placesKnown: placesKnown() }, leads);
      // Another web app of the pair comes on screen first: the address is one of its own.
      if (step && "open" in step && step.app) {
        if (hasApp(step.app)) {
          actions.setApp(step.app, step.open);
          arriving = Date.now() + ARRIVE_MS;
        }
      } else if (step && "open" in step) actions.open(step.open);
      else if (step) actions.select(step.select);
    };

    const observe = (effect: Effect) =>
      Promise.all([
        keeperClient.observe(hash, effect).then(
          (findings) => run(session.addFindings(effect.act, findings)),
          // the keeper is gone or restarting: the next action is observed again
          () => {},
        ),
        // What each version's document fetched so far, values and all.
        readRequests(session.requestWindows()),
      ]);
    const readLogs = ({ n, since }: LogsAsk) =>
      keeperClient.serviceLogs(hash, since).then(
        (logs) => run(session.logsTold(n, logs)),
        () => run(session.logsTold(n, null)),
      );
    const readRequests = (windows: Windows) =>
      keeperClient.requests(hash, windows).then(
        (requests) => run(session.setRequests(requests, windows)),
        // the keeper is restarting: the next facts ask again
        () => session.requestsFailed(windows),
      );
    /** A load of `part` ended: a failure goes into the screen's banner, a success out of it. */
    const loaded = (part: LoadPart, ok: boolean) => {
      const failed = get().failed;
      if (ok !== failed.includes(part)) return;
      set({ failed: ok ? failed.filter((p) => p !== part) : [...failed, part] });
    };
    const loadSchema = async () => {
      try {
        schema = await keeperClient.schema(hash);
        run(session.setSchema(schema));
        loaded("schema", true);
      } catch {
        loaded("schema", false);
      }
    };

    /**
     * The state of the tests of base on the branch's code. While the project asked for them and the run goes (or
     * has not begun on this commit), it is read again every TESTS_POLL_MS — at most TESTS_POLLS times without a state.
     */
    const loadBaseTests = async () => {
      clearTimeout(testsTimer);
      try {
        const reply = await keeperClient.baseTests(hash);
        baseTests = reply;
        set({ baseTests: reply });
        run(session.setBaseTests(reply));
        const going =
          reply.on && (reply.state ? reply.state.phase === "running" : testsPolls++ < TESTS_POLLS);
        if (going && live)
          testsTimer = window.setTimeout(() => void loadBaseTests(), TESTS_POLL_MS);
        else testsPolls = 0;
      } catch {
        // the keeper is restarting: the next view reads it again
      }
    };

    /** The project's noisy fields; a keeper that does not answer leaves them as they were. */
    const loadNoise = async () => {
      try {
        set({ noise: await keeperClient.noise(hash) });
      } catch {
        // the keeper is restarting: the next view reads them again
      }
    };

    /** The review as the keeper sent it last: what the screen reads of it depends on the commit on screen. */
    let sent: ReviewState | null = null;
    const setReview = (from: ReviewState) => {
      sent = from;
      const review = get().pair?.older ? withoutEdits(from) : from;
      const was = get().review;
      set({ review });
      run(session.setReview(review.review.items, review.review.rounds.at(-1)?.n ?? 0));
      // «Start over», in this tab or another: the list and both pages begin again, as the review does.
      if (was && was.review.startedOverAt !== review.review.startedOverAt) beginAgain();
      loaded("review", true);
    };
    const setBranchMap = (branchmap: BranchMap) => {
      // Every recompute of the keeper is broadcast; the revision names the content (service.ts).
      const had = get().branchmap?.revision;
      if (had !== undefined && had === branchmap.revision) return loaded("branchmap", true);
      set({ branchmap });
      // Where a root's place in the code is looked up.
      run(session.setBranchMap(branchmap));
      loaded("branchmap", true);
    };
    const beginAgain = () => {
      byHand(false);
      const path = get().view?.routes[0] ?? "/";
      resetList(path, get().app, true);
      run([]);
      set({ dataBand: null, ...nextLoad(path) });
      framesAnew("again");
    };
    const loadReview = async () => {
      try {
        setReview(await keeperClient.review.get(hash));
      } catch {
        loaded("review", false);
      }
    };
    const loadBranchMap = async () => {
      try {
        setBranchMap(await keeperClient.branchmap.get(hash));
      } catch {
        loaded("branchmap", false);
      }
    };
    /** The places could not be read: the screen opens without them rather than wait. */
    let placesFailed = false;
    /** Every edit of the review the keeper places is in the places read: where it leads is known. */
    const placesKnown = (): boolean => {
      const { places, review } = get();
      if (placesFailed) return true;
      // A record of a page no link leads to is known by the links of this one (`/projects/p-1` of its forecast).
      if (searcher?.telling()) return false;
      const placed = new Set(places?.edits.map((e) => e.uid));
      return (editsOf(review)?.edits ?? []).every(
        (i) =>
          i.subject.kind !== "edit" ||
          i.subject.tier === "basket" ||
          i.gone !== undefined ||
          placed.has(i.id),
      );
    };
    /** Where the edits show (src/places/): read with the map, again after each of its recomputes — «shown» may have moved. */
    const loadPlaces = async () => {
      try {
        set({ places: await keeperClient.places.places(hash) });
        placesFailed = false;
      } catch {
        // No places is no error of the screen: the card says no «Where», and the opening goes on without them.
        placesFailed = true;
      }
      run([]);
    };
    readPlaces = loadPlaces;
    refresh = () => run([]);
    /** Can an agent take a remark of the branch, and how to connect one (the ladder's rungs 2 and 3). */
    let agentAsks = 0;
    let agentTold = 0;
    const loadAgent = async () => {
      const ask = ++agentAsks;
      try {
        const { agent } = await keeperClient.review.wakeState(hash);
        // Asked at each word of the keeper: an earlier ask answered late says what was, not what is.
        if (!agent || ask < agentTold || !live) return;
        agentTold = ask;
        clearTimeout(turnTimer);
        const claimed = claimedNow(agent);
        set({ agent: claimed });
        // The turn may be heard of without an event, its moment moved: asked once more when this one comes.
        // An agent that stopped is said to have a little later (`stoppedAt`): asked again then too — a next turn may have begun,
        // its session may have ended since and can be continued.
        const at = claimed.turn
          ? claimed.turn.until
          : claimed.stopped && claimed.stopped.at + AGENT_STOPPED_AFTER_MS;
        const wait = at === undefined ? 0 : at - Date.now();
        if (wait > 0) turnTimer = window.setTimeout(loadAgent, wait);
      } catch {
        // Not known: the card asks for nothing it cannot say.
        const { agent } = get();
        if (agent) set({ agent: claimedNow(agent) });
      }
    };
    const LOAD: Record<LoadPart, () => Promise<void>> = {
      review: loadReview,
      branchmap: loadBranchMap,
      schema: loadSchema,
    };
    listen = () => {
      let opened = false;
      return keeperClient.events.subscribe({
        // The stream came back after a break: the review and the map changed meanwhile are read
        // again (the server sends only the pairs anew). Its first opening — `load` reads them.
        open: (restarted) => {
          if (opened) {
            runChecked = false;
            void LOAD.review();
            void LOAD.branchmap();
            void loadAgent();
            // A keeper started anew has no proxies for this screen until the view is asked for again —
            // the frames at the old addresses would find nobody: the view is read once the pair is up (`pairChanged`).
            if (restarted) keeperRestarted = true;
          }
          opened = true;
        },
        review: (e) => {
          if (e.hash !== hash) return;
          setReview(e);
          void loadAgent();
        },
        sessions: (e) => {
          const branch = get().pair?.branch;
          if (branch === undefined || e.branches.includes(branch)) void loadAgent();
        },
        branchmap: (e) => {
          if (e.hash !== hash) return;
          setBranchMap(e.map);
          void loadPlaces();
        },
        reasons: (e) => {
          if (e.hash === hash) set({ reasonsRev: get().reasonsRev + 1 });
        },
        places: ({ hash: of, ...reply }) => {
          if (of !== hash) return;
          set({ places: reply });
          run([]);
        },
        // The pair restarts on a new commit or by hand: its proxies close with it, and the
        // keeper brings them back on their ports once it is up — then the frames load anew there.
        pair: (p) => {
          if (p.hash === hash) pairChanged(p);
        },
        // The stream (re)opened with the whole list: events missed meanwhile are in it — the
        // removal too, when a pair the screen showed is not there any more.
        pairs: (list) => {
          runChecked = true;
          const p = list.find((x) => x.hash === hash);
          if (p) pairChanged(p);
          else if (get().status === "ready") pairRemoved();
        },
        removed: (e) => {
          if (e.hash === hash) pairRemoved(e.discarded === true);
        },
      });
    };
    /** The frames leave the pair's addresses (stage.tsx), the banner says why. */
    const pairRemoved = (discarded = false) => {
      clearTimeout(retryTimer);
      set({ removed: true, discarded });
    };
    const pairChanged = (p: Pair) => {
      // Another run: the branch was reviewed anew (`clean`, a playground reset) under the same hash.
      // What the frames found was the removed pair's — not this review's (a repeated review
      // of the same branch); its addresses were too, so once it is up the frames load anew, even
      // when the stream missed its start.
      const anew = pairRun !== undefined && p.createdAt !== pairRun;
      pairRun = p.createdAt;
      if (anew) {
        // The removed pair's databases: the new one's schema is read with its view (reload).
        schema = null;
        baseTests = null;
        set({ baseTests: null });
        run(session.reset(get().path, get().app));
      }
      set({ pair: p });
      // The keeper's run on another commit than the one the line of state is about (a new round): read it.
      const tests = get().baseTests;
      if (tests?.on && p.status === "ready" && tests.state?.sha !== p.sides.branch.sha) {
        void loadBaseTests();
      }
      // On an older commit the list is that commit's own, the review's entries are the tip's.
      const moved = session.setOlder(p.older !== undefined, get().path);
      if (moved) {
        run(moved);
        if (sent) setReview(sent);
      }
      answered(pairEvent(p));
      if (get().status !== "ready") return;
      // A keeper started anew: asking for the view makes it open the proxies the frames stand on.
      if (keeperRestarted && p.status === "ready") {
        keeperRestarted = false;
        return void reload();
      }
      // Another run of the pair, or one the frames let go: other addresses, maybe.
      if ((anew || get().removed) && p.status === "ready") return void reload();
      if (!framesBehind(get().answering)) return;
      if (sameApps(p)) framesBack(p);
      else void reload();
    };
    /** The pair's web apps, by its health step, are the ones the view lists (`pageApps`). */
    const sameApps = (p: Pair) => {
      const apps = pageApps(p);
      const listed = get().view?.apps.map((a) => a.service) ?? [];
      return apps?.length === listed.length && apps.every((s) => listed.includes(s));
    };
    /**
     * Up again with the web apps the view lists: the keeper has
     * brought their proxies back on their ports (ProxyRegistry.follow; the portal says the pair is
     * up only then) — the frames load anew at the addresses they had, on the event's commits, and
     * what a view's load reads besides is read again (a new commit may change the schema).
     */
    const framesBack = (p: Pair) => {
      const view = get().view;
      if (!view) return;
      const sides = {
        base: { ...view.sides.base, sha: p.sides.base.sha },
        branch: { ...view.sides.branch, sha: p.sides.branch.sha },
      };
      set({ view: { ...nextView(view), subject: p.subject, sides }, ...nextLoad() });
      framesAnew();
      run(session.leaveShow());
      void loadSchema();
      void loadBaseTests();
      void loadReview();
      void loadBranchMap();
    };
    /**
     * No web app has answered «/» yet: the view is asked again every
     * RETRY_VIEW_MS until WAIT_VIEW_MS have passed since the screen began to wait; then the person
     * asks again («Try again», `waitAgain`).
     */
    const waitFor = (body: PairView) => {
      const since = get().appWait?.since ?? Date.now();
      const over = Date.now() - since >= WAIT_VIEW_MS;
      set({ status: "waiting", appWait: { services: body.waiting, since, over } });
      if (!over && live) retryTimer = window.setTimeout(load, RETRY_VIEW_MS);
    };

    const actions = {
      setTop: (side: Side) => run(session.setTop(side)),
      toggleTop: () => run(session.toggleTop()),
      toggleHighlight: () => run(session.toggleHighlight()),
      toggleOverview: (on?: boolean) => run(session.toggleOverview(on)),
      oneChange: () => run(session.oneChange()),
      select: (id: string | null, back?: boolean) => {
        goTo(id, () => session.select(id, back));
        leadOn();
      },
      dropTexts: () => {
        if (get().scenarios.texts || get().scenarios.logs) run(session.dropTexts());
      },
      selectShown: (id: string) => {
        // The person is where it is: no way is owed to anything chosen before.
        wanted = null;
        led = null;
        run(session.selectShown(id));
      },
      selectTask: (uid: string | null) => run(session.selectTask(uid)),
      next: () => goStep(1),
      prev: () => goStep(-1),
      setPanelOpen: (panelOpen: boolean) => set({ panelOpen }),
      openLens: (id: string | null) => run(session.openLens(id)),
      setLensPart: (on: boolean) => run(session.setLensPart(on)),
      openGroupLens: (key: string | null) => run(session.openGroupLens(key)),
      pickInGroupLens: (uid: string) => run(session.pickInGroupLens(uid)),
      measureLens: () => run(session.measureLens()),
      setLensRoom: (room: Record<Side, number | null>) => run(session.setLensRoom(room)),
      chooseLensState: (key: string | null) => run(session.chooseLensState(key)),
      setApp: (service: string, path?: string) => {
        if (service === get().app) return;
        wanted = null;
        arriving = null;
        resetList(path ?? get().view?.routes[0] ?? "/", service);
        set({ app: service });
        framesAnew();
        run([]);
      },
      setShowAll: (on: boolean) => run(session.setShowAll(on)),
      retryLogin: () => run(session.retryLogin()),
      setLogin: async (on: boolean) => {
        if (on === loginOn) return;
        loginOn = on;
        if (get().view?.login?.guest) await fresh.signIn(get().path);
        // The proxies switch first, then the stage loads both versions anew on this page.
        const res = await keeperClient.view(hash, on).catch(() => null);
        if (res?.state !== "ready") return;
        resetList(get().path, get().app);
        set({ view: res.view });
        framesAnew();
        run([]);
      },
      toggleMirror: () => run(session.toggleMirror()),
      alignDiverged: (on: boolean) => run(session.alignDiverged(on)),
      setMode: (mode: "overlay" | "split") => run(session.setMode(mode)),
      toggleMode: () => run(session.toggleMode()),
      dismissRoute: (uid: string) => run(session.dismissRoute(uid)),
      dropLeft: (uids: readonly string[]) => run(session.dropLeft(uids)),
      pointNoise: (on: boolean) => run(session.pointNoise(on)),
      pointGroup: (point: PointedGroup | null) => run(session.pointGroup(point)),
      pointMember: (uid: string | null) => run(session.pointMember(uid)),
      hideOffTab: (uids: readonly string[], round?: Readonly<Record<string, RoundKind>>) =>
        run(session.hideOffTab(uids, round)),
      stopRun: () => {
        run(session.stopRun());
      },
      nextStep: (rest?: boolean) => run(session.nextStep(rest)),
      stepTo: (target: number) => run(session.stepTo(target)),
      playScenarios: (items: PlayItem[], mode: "all" | "step", auto?: boolean) => {
        run(session.playScenarios(items, mode, auto));
      },
      playAfresh: (items: PlayItem[], mode: "all" | "step", putBack?: boolean) =>
        fresh.play(items, mode, putBack),
      signInAgain: () => fresh.signIn(get().path),
      signInMyself: () => {
        const s = get();
        const a = app();
        if (s.handSignIn) return signing.again();
        if (!a) return;
        fresh.drop();
        if (s.scenarios.active) run(session.stopRun());
        const at = s.path + s.hash;
        signing.begin({
          signIn: { base: a.base + at, branch: a.branch + at },
          behind: closedPage(s.path, s.redirects, s.view?.routes ?? []),
        });
      },
      cancelSignIn: () => signing.cancel(),
      showPlace: (place: Anchor) => run(session.showPlace(place)),
      placeParts: (asked: PartsAsked | null) => run(session.placeParts(asked)),
      tellChanges: (told: ChangesTold | null) => {
        // Another change, or another place of it: where the last one stood says nothing of it.
        const place = JSON.stringify(told?.open ?? null);
        if (place !== standsFor) setStandRect(null);
        standsFor = place;
        run(session.tellChanges(told));
      },
      choosePart: (part: number | null, lens?: boolean) => run(session.choosePart(part, lens)),
      skipShow: () => run(session.skipShow()),
      liftShow: () => run(session.liftShow()),
      startRecording: () => {
        run(session.startRecording());
      },
      stopRecording: () => {
        const r = session.stopRecording();
        run(session.repaint());
        return r;
      },
      say: async (about: string, input: SayInput) => {
        decides();
        // An objection is to a number's own effect; any other word is the edit's the difference comes from.
        const own = input.type === "objection" || input.type === "withdraw";
        const item = own ? about : wordsGoTo(get().review?.review, get().selection, about);
        // Neither version answers — nothing is accepted, whatever input asked (a button, A, a group, the lens, a frame).
        if (input.type === "accept" && !canAccept(get())) throw new Error(PAUSED_ACCEPT_HINT);
        // Only what was shown is accepted by itself, whatever input asked; its page is on the way — what it shows is looked at first.
        const unseen = input.type === "accept" ? unseenOf(get(), item) : null;
        if (unseen) throw new Error(unseen === "on-the-way" ? EDIT_WORDS.onTheWay : GATE.notShown);
        // A decision is written: the panel no longer points at a button.
        set({ decisionPoint: null });
        // A step done in one version stands under its element — accepted (or taken back) with it.
        for (const c of sayAlong(item, input, get().entries))
          await keeperClient.review.say(hash, c.uid, c.input);
      },
      // The keeper's answer is the review after it: the screen has it by then, whenever the event comes.
      acceptChanges: async (keys: readonly string[], on: boolean) => {
        decides();
        if (on && !canAccept(get())) throw new Error(PAUSED_ACCEPT_HINT);
        set({ decisionPoint: null });
        setReview(await keeperClient.review.acceptReason(hash, keys, on));
      },
      acceptSame: async (ids: readonly string[], on: boolean) => {
        decides();
        if (on && !canAccept(get())) throw new Error(PAUSED_ACCEPT_HINT);
        set({ decisionPoint: null });
        setReview(await keeperClient.review.acceptSame(hash, ids, on));
      },
      markRead: async (ids: readonly string[], on: boolean) => {
        decides();
        set({ decisionPoint: null });
        setReview(await keeperClient.review.markRead(hash, ids, on));
      },
      startOver: async () => {
        decides();
        fresh.drop();
        set({ decisionPoint: null });
        // The databases first: should they not reset, the review is as it was. What the apps keep in the browser goes as the
        // pages begin again (`beginAgain`).
        if (get().view?.login?.guest) await fresh.signIn(get().path);
        const seeded = seededPoint(get().pair);
        if (seeded) await keeperClient.pairs.resetTo(hash, seeded.id);
        await keeperClient.review.startOver(hash);
      },
      accept: async (about: string) => {
        const item = wordsGoTo(get().review?.review, get().selection, about);
        await actions.say(item, { type: "accept" });
        const next = nextToDecide(get(), item);
        if (next) actions.select(next);
      },
      returnWork: async (opts?: { updateFromMain?: boolean; commit?: boolean }) => {
        decides();
        return keeperClient.review.returnWork(hash, opts);
      },
      wakeState: async () => (await keeperClient.review.wakeState(hash)).state,
      hasChat: async () => (await keeperClient.review.chat(hash)).chat,
      openChat: async () => {
        await keeperClient.review.openChat(hash);
      },
      codeOf: async (paths: readonly string[]) =>
        (await keeperClient.review.code(hash, paths)).files,
      merge: async (force: boolean, how?: MergeAsk) => {
        decides();
        const sheet = get().sheet;
        const seen = sheet?.kind === "merge" ? sheet.seen : undefined;
        return keeperClient.review.merge(hash, force, { seen, ...how });
      },
      uncommittedWork: async () => (await keeperClient.review.uncommitted(hash)).work,
      commitWork: async (of: string, message: string) => {
        decides();
        return keeperClient.review.commitWork(hash, of, message);
      },
      folderKept: async () => (await keeperClient.review.folderKept(hash)).stays,
      switchToMain: () => keeperClient.review.switchToMain(hash),
      discard: () => keeperClient.review.discard(hash),
      // A merge dialog remembers the commit the screen stood on as it opened — not the one it stands on
      // later, the pair moves on by itself.
      setSheet: (sheet: Sheet | null) =>
        set({
          sheet:
            sheet?.kind === "merge" && sheet.seen === undefined
              ? { ...sheet, seen: shownCommit(get().pair) }
              : sheet,
        }),
      ...composerActions(set, get),
      pointDecision: (kind: DecisionKey | null, item?: string) =>
        set(pointAt(get(), kind, item === undefined ? changeDecided(get()) : undefined)),
      reload: () => {
        for (const part of get().failed) void LOAD[part]();
      },
      openTestCard: (uid: string | null) => set({ testCard: uid }),
      openData: (uid: string | null) => set({ dataBand: uid }),
      openFile: (path: string | null): void => openFileAction(set, get, () => actions)(path),
      openCode: (of: ChangeCodeOf | null): void => openCodeAction(set, get, () => actions)(of),
      uncover: (ask: UncoverAsk | null) => run(session.uncover(ask)),
      runBaseTestsAgain: () => {
        void keeperClient.baseTestsAgain(hash).then(() => {
          testsPolls = 0;
          void loadBaseTests();
        });
      },
      stopBaseTests: () => {
        void keeperClient.baseTestsStop(hash).then(() => void loadBaseTests());
      },
      setTestsMode: (mode: TestsMode) => {
        void keeperClient.baseTestsMode(hash, mode).then(() => {
          testsPolls = 0;
          void loadBaseTests();
        });
      },
      setTestsAuto: (on: boolean) => {
        void keeperClient.baseTestsAuto(hash, on).then(() => void loadBaseTests());
      },
      reloadFrames: () => {
        set(nextLoad());
        framesAnew();
        run([]);
      },
      waitAgain: () => {
        const wait = get().appWait;
        if (!wait) return;
        clearTimeout(retryTimer);
        set({ appWait: { ...wait, since: Date.now(), over: false } });
        void load();
      },
      // The pair's own events say the rest: «restarting», then up — the frames anew.
      restart: () => keeperClient.pairs.start(hash),
      // The keeper brings the pair to the tip (a new round); its events say the rest, as above.
      // `committed` — «Back to the commit»: the tip without the folder's uncommitted work.
      reviewTip: (opts?: { committed?: boolean }) =>
        keeperClient.pairs.create({ branch: get().view?.branch ?? "", ...opts }),
      commits: () => keeperClient.pairs.commits(hash),
      hold: (sha: string | null) => keeperClient.pairs.hold(hash, sha),
      // The versions restart on their databases; the pair's events reload the frames.
      savePoint: async (name?: string) => (await keeperClient.pairs.savePoint(hash, name)).point,
      resetTo: async (id: string) => (await keeperClient.pairs.resetTo(hash, id)).point,
      loadNoise: () => void loadNoise(),
      // The marks come with the page's requests: read them again, the analysis drops (or brings back) the item.
      markNoise: async (field: NoisyField, on: boolean) => {
        const { marked } = await keeperClient.markNoise(hash, field, on);
        set({ noise: { marked, found: get().noise?.found ?? [] } });
        if (on) run(session.dropMarked(marked));
        // The marks travel with the answers: the page's answers come again whole — the item goes (or comes back) at once.
        const windows = session.requestWindows(true);
        await keeperClient.requests(hash, windows).then(
          (requests) => run(session.marksChanged(requests, windows)),
          // the keeper is restarting: the mark is saved, the review opened again reads it
          () => {},
        );
      },
      open: (path: string) => {
        run(session.playScenarios([{ name: `Open ${path}`, start: path, steps: [] }], "all"));
      },
      openTab: (uid: string, path: string, tab: string) => {
        run(session.openTab(uid, path, tab));
      },
      searchPlace: (key: string) => searcher?.search(key),
      stopSearch: () => searcher?.stop(),
      walkTo: (uid: string, path: string, steps: readonly PressStep[]) => {
        run(
          session.walkTo(
            uid,
            path,
            steps.map(({ step, alone }) => ({ step, ...(alone ? { alone: "branch" } : {}) })),
          ),
        );
      },
    };

    onMessage = (e: MessageEvent) => {
      const a = app();
      if (!a || !isWire(e.data) || e.data.pair !== hash) return;
      // The branch's unseen probe frame says one thing (its origin is the probe port's, no version's).
      if (e.source !== null && e.source === dataFrameWindow()) {
        if (e.data.type === "data-look")
          probe?.heard(e.data as unknown as Extract<AgentMessage, { type: "data-look" }>);
        return;
      }
      const side = SIDES.find((s) => a[s] === e.origin);
      // A document that has gone has no window: the last words of a page a link just left (the step and
      // its action) come with no source, once the frame has its next document. The origin says whose they are: a page
      // of this origin can say anything from the frame anyway, and nobody else posts to this window.
      if (!side) return;
      // Base's unseen frame says one thing, and is no version on screen.
      if (e.source !== null && e.source === lookFrame?.contentWindow) {
        const said =
          side === "base" ? frameIntent(e.data, { holdsFocus: false, layerOpen: false }) : null;
        if (said?.kind === "session" && said.msg.type === "look") run(session.heardLook(said.msg));
        return;
      }
      const heard =
        e.source === null ? isLastWord(e.data.type) : e.source === frames[side]?.contentWindow;
      if (!heard) return;
      // A key counts only from the frame the portal's focus is in (inbound.ts). What the portal
      // knows itself is where its focus is. (A page can still draw the focus into its frame by script and speak for the
      // person there: a known limit.)
      const holdsFocus =
        (e.data.type === "hotkey" || e.data.type === "pick" || e.data.type === "view") &&
        document.activeElement === frames[side];
      // While a dialog, a sheet or a menu is open the person's keys are its own, from a frame too.
      const intent = frameIntent(e.data, { holdsFocus, layerOpen: modalLayerOpen() });
      if (intent?.kind === "session") {
        const { type } = intent.msg;
        // The page moved under the hint, or the person pressed the site by the key.
        if (type === "scroll" || type === "hotkey") closeSiteHint();
        if (intent.msg.type === "step" && intent.msg.step.type === "click" && get().clicks)
          siteUsed();
        if (PERSON_ACTS.has(intent.msg.type)) acted();
        // A step the agent does itself is no «step» of its own: these are the person's.
        if (PERSON_WRITES.has(intent.msg.type)) fresh.acted();
      }
      switch (intent?.kind) {
        // In the app whose frame it is — its paths are read by that app's module map; the
        // keeper keeps only the paths this version's proxy served.
        case "loaded":
          report(side, () =>
            keeperClient.branchmap.loaded(hash, side, intent.path, intent.urls, a.service),
          );
          return;
        // The components the document drew there: told once the versions have met, with how they were drawn.
        case "drawn":
          drew.push({ side, app: a.service, said: intent });
          tellDrawn();
          return;
        // The proxy's 502 page (no agent there) says the version's server did not answer.
        case "down":
          answered({ type: "down", side, status: intent.status, error: intent.error });
          return;
        // The view's zoom asked in the site: the stage's gestures do it (ZoomParts.tsx).
        case "view":
          frameView?.(side, intent);
          return;
        // The window drawn as a picture for the lens (lens-snap.ts).
        case "snap":
          snapped(side, intent);
          return;
        // The panel's keys pressed while the focus is in the site.
        case "navigate":
          navigate(intent.key, get(), actions);
          keyPressed(intent.key);
          return;
        // A click on a change of the page, or past them all.
        case "pick": {
          acted();
          closeSiteHint();
          // On a button of the site's own: how to press it is said there, until the person knows.
          const told = () => !!intent.control && showSiteHint({ side, at: intent.at });
          if (intent.i === null) {
            if (intent.n === undefined) {
              run(session.toggleOverview(told() || undefined));
              return;
            }
            const of = session.uidOfNumber(intent.n);
            run(session.oneChange());
            if (isTold(hash)) openChangeNow(intent.n);
            else if (of) openChange(of, get(), actions);
            return;
          }
          // The frame of the change in hand, not its number: there is nothing to open.
          const inHand = intent.n === undefined && !get().overview && session.hasInHand();
          if (inHand && told()) return;
          const uid = session.changeAt(side, intent.seq, intent.i);
          const part = partOf(uid);
          if (inHand && part === null) return;
          const change = session.changeNumberAt(side, intent.seq, intent.i);
          run(session.oneChange());
          if (part !== null) partHandsNow()?.choose(part);
          // The number is a change's: that change opens, as by its tile.
          else if (change !== null) openChangeNow(change);
          else if (uid) openChange(uid, get(), actions);
          return;
        }
        case "hand-signed":
          signing.signed(side);
          return;
        // Where the open change's place stands now.
        case "stands":
          if (side === "branch" && session.isStand(intent.seq, intent.i)) setStandRect(intent.rect);
          return;
        // A or C pressed in the site: the panel points at the button; the focus stays where it is.
        case "point":
          actions.pointDecision(intent.key);
          return;
        case "session":
          if (intent.msg.type === "hello") {
            parting.helloAt[side] = Date.now();
            answered({ type: "hello", side });
            // A document just loaded knows nothing of the scale it is drawn at.
            sendZoom?.(side);
            signing.hello(side);
          }
          run(session.onAgent(side, intent.msg));
      }
    };

    // ---- the pair's view ----
    load = async () => {
      try {
        const res = await keeperClient.view(hash, loginOn);
        if (res.state === "not-ready") {
          set({ status: "not-ready", appWait: null });
          // Asked again while the screen is up; a screen attached later asks itself (attach).
          if (live) retryTimer = window.setTimeout(load, RETRY_VIEW_MS);
          return;
        }
        const body = res.view;
        opensAs = null;
        if (!body.apps.length) {
          if (body.waiting.length) return waitFor(body);
          throw new Error("No branch service answers HTML at “/” — nothing to show.");
        }
        const service = get().app ?? body.apps[0]?.service ?? null;
        if (!get().view) session.reset(body.routes[0] ?? "/", service);
        session.secondLook(body.secondLook === true);
        set({
          status: "ready",
          appWait: null,
          removed: false,
          discarded: false,
          view: body,
          app: service,
          ...nextLoad(),
        });
        set({ signedByHand: handSigned.has(handKey()) });
        framesAnew();
        // The versions loaded anew (a new round, a restart): the probe asks for its ports and judges again.
        probe?.reset();
        run([...session.leaveShow(), ...session.forgetData()]);
        void loadSchema();
        void loadBaseTests();
        void loadReview();
        void loadBranchMap().then(loadPlaces);
        void loadNoise();
        void loadAgent();
      } catch (e) {
        set({ status: "error", error: (e as Error).message });
      }
    };
    void load();
    /** One reload at a time: the pair's events come in bursts while it starts. */
    let reloading: Promise<void> | null = null;
    const reload = () => {
      reloading ??= load().finally(() => {
        reloading = null;
        // It moved on again while the view was loading.
        if (get().status === "ready" && framesBehind(get().answering)) void reload();
      });
      return reloading;
    };

    /**
     * The «Decide» journal: each change of «Decide» with no word of the person's, a line next to the
     * review's draft. Reads the screen only; a tab of its own (two tabs of one pair write two journals' lines, each with its id).
     */
    const tab = Math.random().toString(36).slice(2, 8);
    const journal = new DecideJournal({
      snap: () => selfCheckSnap(get()),
      stepsAfter: (t) => session.stepsAfter(t),
      wrote: (span) => keeperClient.wrote(hash, span),
      write: (line) => keeperClient.review.decideLog(hash, { ...line, tab }),
    });
    tick = () => {
      run(session.poll());
      // A frame's silence is said after SILENT_MS: the clock decides, not an event.
      checkAnswering();
      if (get().status === "ready") {
        try {
          journal.tick();
        } catch {
          // The journal is Twinfork's own record: a snapshot it could not take costs a line, never the screen.
        }
      }
    };
    // A removed pair's frames load about:blank: no hello comes from there, and none is waited for.
    frameLoaded = (side) => {
      if (!get().removed) answered({ type: "load", side, at: Date.now() });
    };
    return actions;
  });
  // Symmetric, so React's mount → unmount → mount (StrictMode) leaves exactly one listener.
  store.attach = () => {
    live = true;
    window.addEventListener("message", onMessage);
    window.addEventListener("pointerdown", acted, true);
    window.addEventListener("keydown", acted, true);
    // A screen with no page of its own (the controller's tests) searches nothing.
    if (typeof document !== "undefined")
      searcher ??= placeSearch({
        hash,
        client: keeperClient.places,
        get: store.get,
        document,
        size: () => {
          const f = frames.branch ?? frames.base;
          return { width: f?.clientWidth || 1280, height: f?.clientHeight || 800 };
        },
        busy: () => {
          const s = store.get();
          return (
            s.status !== "ready" ||
            !!s.recording ||
            s.run?.status.state === "running" ||
            comparingNow(s) ||
            Date.now() - actedAt < ACT_QUIET_MS
          );
        },
        screen: (service, side) => {
          const { view, app } = store.get();
          const origin = view?.apps.find((x) => x.service === app)?.[side];
          const window = frames[side]?.contentWindow;
          return app === service && window && origin ? { window, origin } : null;
        },
        readPlaces: () => readPlaces(),
        changed: () => refresh(),
      });
    pollTimer = window.setInterval(() => tick(), POLL_MS);
    loadListeners.add(frameLoaded);
    const tellFrame = (side: Side, msg: PortalMessage) => {
      const { view, app } = store.get();
      const a = view?.apps.find((x) => x.service === app);
      const w = frames[side]?.contentWindow;
      if (w && a) w.postMessage({ twinfork: 1, pair: hash, side, ...msg }, a[side]);
    };
    onSnapSend(tellFrame);
    sendZoom = (side) => {
      const { view, app } = store.get();
      const a = view?.apps.find((x) => x.service === app);
      const w = frames[side]?.contentWindow;
      if (w && a)
        w.postMessage(
          {
            twinfork: 1,
            pair: hash,
            side,
            type: "zoom",
            ...zooms[side],
            panel: panelPlace,
            ...(touchScreen ? { touch: true } : {}),
          },
          a[side],
        );
    };
    unsubscribe = listen();
    // The hint lies over the page: its frames step back under it.
    let soft = false;
    hintGone = onSiteHint(() => {
      const on = siteHint() !== null;
      if (on === soft) return;
      soft = on;
      for (const side of SIDES) tellFrame(side, { type: "soft", on });
    });
    // The pair was not ready when the screen went away (or before it came), or no web app had
    // answered yet and the wait was not over: ask again.
    const { status, appWait } = store.get();
    if (status === "not-ready" || (status === "waiting" && !appWait?.over)) void load();
  };
  store.dispose = () => {
    disposeProbe();
    live = false;
    window.removeEventListener("message", onMessage);
    window.removeEventListener("pointerdown", acted, true);
    window.removeEventListener("keydown", acted, true);
    // The screen went away: its search ends with it (what it found stays the keeper's).
    dropPlay();
    dropSigning();
    searcher?.stop();
    searcher = null;
    loadListeners.delete(frameLoaded);
    onSnapSend(null);
    hintGone?.();
    closeSiteHint();
    sendZoom = null;
    unsubscribe();
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    clearTimeout(turnTimer);
    clearTimeout(retryTimer);
    clearTimeout(testsTimer);
    clearInterval(pollTimer);
  };
  // Read-only handle for browser checks (Playwright) and debugging in the console.
  (window as unknown as { __twinforkCompare?: CompareStore }).__twinforkCompare = store;
  // How long the repeats took (the tutorial reads it; not part of the screen's state).
  (window as unknown as MirrorTimingGlobal)[MIRROR_TIMING_GLOBAL] = () => session.mirrorTimings();
  // The list as the self-checks read it (src/compare/self-check.ts, scripts/self-check.ts): read only.
  (window as unknown as SelfCheckGlobal)[SELF_CHECK_GLOBAL] = (step) =>
    selfCheckSnap(store.get(), step);
  // …and what the versions wrote over a span, for the probe's «Decide» lines: read only too.
  (window as unknown as SelfCheckWroteGlobal)[SELF_CHECK_WROTE] = (t0, t1) =>
    keeperClient.wrote(hash, { t0, t1 });
  return store;
}
