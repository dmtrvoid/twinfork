// A fake keeper client for the compare screen's tests: the whole `KeeperClient` shape, so a change
// to a method's answer turns the test red in `tsc` instead of leaving a stale `as unknown` fake
// that still answers the old shape. What a test does not fake throws, naming the method.
import { parseChoice } from "../../../compare/device-choice.js";
import { noFileWaits } from "../../../review/counting.js";
import { type Message, REVIEW_VERSION } from "../../../review/types.js";
import type { Pair, Side, SideState } from "../../../types.js";
import type { KeeperClient, ReviewState } from "../../keeper";

const unfaked = (name: string) => (): never => {
  throw new Error(`KeeperClient.${name} is not faked here`);
};

/** What a test fakes: a method of the client, or some methods of a group (`review`, `pairs` …). */
export type KeeperOverrides = {
  [K in keyof KeeperClient]?: KeeperClient[K] extends (...args: never[]) => unknown
    ? KeeperClient[K]
    : Partial<KeeperClient[K]>;
};

export function fakeKeeperClient(over: KeeperOverrides = {}): KeeperClient {
  return {
    meta: unfaked("meta"),
    // The device of the project: desktop, nothing kept.
    device: async () => parseChoice(null),
    setDevice: async () => {},
    mobileHint: async () => ({ reason: null }),
    branches: unfaked("branches"),
    branchKnown: unfaked("branchKnown"),
    view: unfaked("view"),
    asGuest: unfaked("asGuest"),
    observe: unfaked("observe"),
    requests: unfaked("requests"),
    // The «Decide» journal asks on its own: nothing written known, its lines let go.
    wrote: async () => ({
      requests: { base: null, branch: null },
      rows: { base: null, branch: null },
    }),
    // Told on its own as a play begins and ends: the versions of a test have no databases.
    dataWas: async () => null,
    schema: unfaked("schema"),
    baseTests: unfaked("baseTests"),
    baseTestsAgain: unfaked("baseTestsAgain"),
    baseTestsStop: unfaked("baseTestsStop"),
    baseTestsMode: unfaked("baseTestsMode"),
    baseTestsAuto: unfaked("baseTestsAuto"),
    answers: unfaked("answers"),
    answerRule: unfaked("answerRule"),
    setClock: unfaked("setClock"),
    putRows: unfaked("putRows"),
    allowedCommands: unfaked("allowedCommands"),
    allowCommands: unfaked("allowCommands"),
    runCommand: unfaked("runCommand"),
    serviceLogs: unfaked("serviceLogs"),
    probe: async () => ({ apps: [] }),
    probeSwap: unfaked("probeSwap"),
    noise: unfaked("noise"),
    markNoise: unfaked("markNoise"),
    ...over,
    pairs: {
      create: unfaked("pairs.create"),
      start: unfaked("pairs.start"),
      stop: unfaked("pairs.stop"),
      remove: unfaked("pairs.remove"),
      retry: unfaked("pairs.retry"),
      autoFollow: unfaked("pairs.autoFollow"),
      savePoint: unfaked("pairs.savePoint"),
      resetTo: unfaked("pairs.resetTo"),
      commits: unfaked("pairs.commits"),
      hold: unfaked("pairs.hold"),
      openReview: unfaked("pairs.openReview"),
      awaitTelling: unfaked("pairs.awaitTelling"),
      log: unfaked("pairs.log"),
      logUrl: unfaked("pairs.logUrl"),
      ...over.pairs,
    },
    scenarios: {
      list: unfaked("scenarios.list"),
      get: unfaked("scenarios.get"),
      save: unfaked("scenarios.save"),
      rename: unfaked("scenarios.rename"),
      remove: unfaked("scenarios.remove"),
      ...over.scenarios,
    },
    ways: { tried: unfaked("ways.tried"), say: unfaked("ways.say"), ...over.ways },
    replay: {
      pending: unfaked("replay.pending"),
      start: unfaked("replay.start"),
      ack: unfaked("replay.ack"),
      result: unfaked("replay.result"),
      wait: unfaked("replay.wait"),
      cancel: unfaked("replay.cancel"),
      ...over.replay,
    },
    sessions: {
      put: unfaked("sessions.put"),
      get: unfaked("sessions.get"),
      turn: unfaked("sessions.turn"),
      end: unfaked("sessions.end"),
      ...over.sessions,
    },
    review: {
      get: unfaked("review.get"),
      seen: unfaked("review.seen"),
      say: unfaked("review.say"),
      acceptSame: unfaked("review.acceptSame"),
      markRead: unfaked("review.markRead"),
      startOver: unfaked("review.startOver"),
      decideLog: async () => ({ ok: true as const }),
      returnWork: unfaked("review.returnWork"),
      wakeState: unfaked("review.wakeState"),
      answered: unfaked("review.answered"),
      chat: unfaked("review.chat"),
      openChat: unfaked("review.openChat"),
      code: unfaked("review.code"),
      merge: unfaked("review.merge"),
      uncommitted: unfaked("review.uncommitted"),
      commitWork: unfaked("review.commitWork"),
      folderKept: unfaked("review.folderKept"),
      switchToMain: unfaked("review.switchToMain"),
      discard: unfaked("review.discard"),
      summary: unfaked("review.summary"),
      summaryInput: unfaked("review.summaryInput"),
      reasons: async () => ({ reasons: null }),
      acceptReason: unfaked("review.acceptReason"),
      ...over.review,
    },
    branchmap: {
      get: unfaked("branchmap.get"),
      loaded: unfaked("branchmap.loaded"),
      drawn: unfaked("branchmap.drawn"),
      parted: unfaked("branchmap.parted"),
      ...over.branchmap,
    },
    events: {
      subscribe: unfaked("events.subscribe"),
      ...over.events,
    },
    // Where the edits show: the keeper knows none; a search is not faked.
    places: {
      places: async () => ({ sha: "", edits: [] }),
      search: unfaked("places.search"),
      ports: unfaked("places.ports"),
      next: unfaked("places.next"),
      pressed: unfaked("places.pressed"),
      arrived: unfaked("places.arrived"),
      links: async () => {},
      ...over.places,
    },
  };
}

/** The keeper's review of a pair with nothing found in it yet. */
export function emptyReviewState(branch = "b"): ReviewState {
  return {
    review: { version: REVIEW_VERSION, branch, rounds: [], items: [] },
    readiness: {
      accepted: 0,
      total: 0,
      open: [],
      ready: false,
      holds: ["not-compared"],
      unproven: [],
      same: [],
      reads: [],
      objections: 0,
      recheck: [],
      notes: 0,
      onChanges: 0,
      files: { total: 0, accepted: 0, byWait: noFileWaits(), partPages: 0, unshownLines: 0 },
      earlier: 0,
      decisions: {
        total: 0,
        accepted: 0,
        open: 0,
        recheck: 0,
        earlier: 0,
        toShow: 0,
        toAccept: 0,
        toRead: 0,
      },
    },
  };
}

/** The answer to a person's remark that a fake keeper gives back. */
export const SAID: { message: Message } = {
  message: { id: "m1", at: "2026-10-22T00:00:00.000Z", round: 1, from: "person", type: "accept" },
};

/** One version of a pair with nothing running: the fields a test does not look at are filled. */
export function fakeSide(side: Side, over: Partial<SideState> = {}): SideState {
  return {
    dir: `/fake/${side}/app`,
    sha: side === "base" ? "a1c9e02" : "7f3b1d4",
    dbDir: `/fake/${side}/pgdata`,
    logs: `/fake/${side}/logs`,
    dbPort: 0,
    ports: {},
    pids: {},
    steps: [],
    seeded: true,
    ...over,
  };
}

/** A pair as the keeper's events give it, complete: a test says only what it looks at. */
export function fakePair(
  over: Partial<Omit<Pair, "sides">> & { sides?: { [S in Side]?: Partial<SideState> } } = {},
): Pair {
  const { sides, ...rest } = over;
  return {
    hash: "aaaa1111",
    dir: "/fake",
    branch: "modal-edit",
    subject: "",
    source: { kind: "branch" },
    liveness: "active",
    desired: "running",
    status: "ready",
    createdAt: 0,
    ...rest,
    sides: { base: fakeSide("base", sides?.base), branch: fakeSide("branch", sides?.branch) },
  };
}
