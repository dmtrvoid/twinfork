// May the compare screen play a scenario run now? Only when both versions answer on the commit
// the pair is up on. A new commit of the branch restarts the pair: its proxies go
// down with it, and a run sent as soon as the pair is `ready` navigated the frames to closed ports
// and waited 20 s for versions that were not there. The
// keeper brings the proxies back on the same ports once the pair is up (`ProxyRegistry.follow`);
// the frames' documents are of the old start all the same. Pure: the screen's controller feeds it
// the pair's events, its own view loads and the frames' hellos.
//
// The same knowledge says when a version does NOT answer, and why — the pair is down
// (the keeper's event: a service exited, a step failed, stopped, restarting), the proxy's own
// page said the server did not answer (502), or a document loaded and its agent stayed silent.
import { SILENT_MS } from "../text/rules.js";
import type { SignInStop } from "../text/sign-in-words.js";
import { type Pair, type PairStatus, SIDES, type Side, type StepId } from "../types.js";

export { SILENT_MS };

/** A version's step that failed, as the keeper's pair event says: which, and the service if any. */
export interface Failure {
  step: StepId;
  /** The service that is not running (a start or health failure); null — the step is not one. */
  service: string | null;
  /** The step's one-line cause from the real output («api exited»). */
  error: string | null;
}

/** The pair is not up: why, as the keeper's event says. */
export interface PairDown {
  status: Exclude<PairStatus, "ready">;
  /** Per version: its failed step (status "failed"). */
  failed: Partial<Record<Side, Failure>>;
}

/**
 * The document in a frame now: its agent said hello; the proxy's own page said the server did not
 * answer; it loaded and said nothing (since when); or nothing has loaded or answered yet.
 */
export type FrameDoc =
  | { state: "waiting" }
  | { state: "answered" }
  | { state: "down"; status: number; error: string }
  | { state: "quiet"; since: number };

/** Why a version does not answer now (`unavailable`). */
export type Unavailable =
  /** The pair was stopped by hand. */
  | { why: "stopped" }
  /** The pair restarts (a new commit of the branch, or a start by hand). */
  | { why: "starting" }
  /** A step of this version failed — a service exited, or a step of a restart. */
  | ({ why: "failed" } & Failure)
  /** The proxy's own page: the version's server did not answer (502). */
  | { why: "down"; status: number; error: string }
  /** A document loaded `since` and its agent has not said hello for SILENT_MS. */
  | { why: "silent"; since: number };

export interface Answering {
  /**
   * The pair as the keeper last said: up (ready) or not, on this branch commit; `down` — why not
   * (null when up; an event that did not say is a restart).
   */
  pair: { up: boolean; sha: string | null; down: PairDown | null };
  /** The view the frames were loaded from: its branch commit; `gone` — the pair went down since. */
  frames: { sha: string; gone: boolean } | null;
  /** The frames that said hello since they were loaded from that view. */
  hello: Record<Side, boolean>;
  /** Each frame's document now; `said` — its document spoke (hello, 502) since its last load. */
  docs: Record<Side, { now: FrameDoc; said: boolean }>;
}

export type AnsweringEvent =
  /** The pair changed (the keeper's `pair` event; `pairEvent` builds it from the pair). */
  | { type: "pair"; up: boolean; sha: string; down?: PairDown }
  /** The frames load anew from a view of this branch commit (a view is given only for a ready pair). */
  | { type: "frames"; sha: string }
  /** The frames load anew by the screen's own word («Start over»), whatever the pair is at. */
  | { type: "again"; sha: string }
  /** A new document in a frame said hello. */
  | { type: "hello"; side: Side }
  /** The proxy's own error page in a frame: the version's server did not answer. */
  | { type: "down"; side: Side; status: number; error: string }
  /** A frame finished loading a document (the iframe's `load`), at this time. */
  | { type: "load"; side: Side; at: number };

const WAITING = { now: { state: "waiting" }, said: false } as const;
const NO_DOCS: Answering["docs"] = { base: WAITING, branch: WAITING };
const ANSWERED = { now: { state: "answered" }, said: false } as const;
/** A pair event that says it is down and not why: it is on its way up again. */
const RESTARTING: PairDown = { status: "starting", failed: {} };

export const NOT_ANSWERING: Answering = {
  pair: { up: false, sha: null, down: null },
  frames: null,
  hello: { base: false, branch: false },
  docs: NO_DOCS,
};

/** Both versions answer on `sha` (the screen's fixtures and harnesses, which have no frames). */
export const answeringOn = (sha: string): Answering => ({
  pair: { up: true, sha, down: null },
  frames: { sha, gone: false },
  hello: { base: true, branch: true },
  docs: { base: ANSWERED, branch: ANSWERED },
});

export function answering(a: Answering, e: AnsweringEvent): Answering {
  switch (e.type) {
    case "pair":
      return {
        ...a,
        pair: { up: e.up, sha: e.sha, down: e.up ? null : (e.down ?? RESTARTING) },
        // The proxies close with the pair: the frames' documents are of a version that is gone.
        frames: a.frames && !e.up ? { ...a.frames, gone: true } : a.frames,
      };
    case "frames":
      return {
        pair: { up: true, sha: e.sha, down: null },
        frames: { sha: e.sha, gone: false },
        hello: { base: false, branch: false },
        docs: NO_DOCS,
      };
    case "again": {
      // Loaded while the versions restart, they are of no version: they load once more when the pair is up.
      const { pair } = a;
      const frames = { sha: e.sha, gone: !pair.up };
      return { pair, frames, hello: { base: false, branch: false }, docs: NO_DOCS };
    }
    case "hello":
      return a.frames
        ? {
            ...a,
            hello: { ...a.hello, [e.side]: true },
            docs: { ...a.docs, [e.side]: { now: { state: "answered" }, said: true } },
          }
        : a;
    case "down":
      return a.frames
        ? {
            ...a,
            docs: {
              ...a.docs,
              [e.side]: { now: { state: "down", status: e.status, error: e.error }, said: true },
            },
          }
        : a;
    case "load": {
      if (!a.frames) return a;
      // The agent says hello while the document parses, before it has loaded: a load with no word
      // since the last one is a document that has not spoken (yet).
      const d = a.docs[e.side];
      const doc = d.said
        ? { ...d, said: false }
        : { now: { state: "quiet", since: e.at } as const, said: false };
      return { ...a, docs: { ...a.docs, [e.side]: doc } };
    }
  }
}

/** The frames are of the pair as it is now, and both said hello: a run's first step reaches them. */
export function canPlay(a: Answering): boolean {
  const f = a.frames;
  return (
    f !== null && !f.gone && a.pair.up && f.sha === a.pair.sha && SIDES.every((s) => a.hello[s])
  );
}

/**
 * The pair is up, but the frames are of an earlier start or commit: they load anew. The keeper has
 * brought the proxies back on their ports (ProxyRegistry.follow) — the frames keep their addresses;
 * the view is asked again only when the pair's web apps are not the ones it listed (`pageApps`).
 */
export function framesBehind(a: Answering): boolean {
  const f = a.frames;
  return a.pair.up && f !== null && (f.gone || f.sha !== a.pair.sha);
}

/** The version a service of the pair is read in: the branch's, else base's (the branch removed it). */
export const serviceSide = (p: Pair, service: string): Side =>
  p.sides.branch.absent?.includes(service) ? "base" : "branch";

/**
 * Whether the pair's service answers HTML on «/», as the `health` step of its last start heard it,
 * in the version that has it (`serviceSide`); undefined — not heard (its first page compiled past
 * the probe's wait, or the pair was saved before the step kept its answer).
 */
export const pageAnswer = (p: Pair, service: string): boolean | undefined =>
  p.sides[serviceSide(p, service)].html?.[service];

/**
 * The services whose first page is a sign-in page in both versions, while the config names no user to sign in as: the
 * pages behind it are in no comparison. A sign-in page in one version only is a difference, the comparison's to show.
 */
export function atSignIn(p: Pair, login: unknown): SignInStop[] {
  if (login) return [];
  const { base, branch } = p.sides;
  return Object.entries(branch.signIn ?? {}).flatMap(([service, path]) => {
    const was = base.signIn?.[service];
    return was === undefined ? [] : [{ service, base: was, branch: path }];
  });
}

/**
 * The pair's web apps by its `health` step (`pageAnswer`): its services, in either version, that
 * answer HTML on «/»; null — one of them was not heard, only the view's probe can tell.
 */
export function pageApps(p: Pair): string[] | null {
  const { base, branch } = p.sides;
  const services = Object.keys(branch.ports).filter(
    (s) => !(base.absent?.includes(s) && branch.absent?.includes(s)),
  );
  const heard = services.map((s) => pageAnswer(p, s));
  return heard.includes(undefined) ? null : services.filter((_, n) => heard[n]);
}

/**
 * Why each version does not answer now; null — it answers (or may still: a document that
 * loaded less than SILENT_MS ago). The pair's own state goes first: a pair that is down closes
 * the proxies of both versions, whatever the frames still show.
 */
export function unavailable(a: Answering, now: number): Record<Side, Unavailable | null> {
  const down = a.frames ? a.pair.down : null;
  if (down?.status === "stopped" || down?.status === "starting") {
    const why = { why: down.status } as const;
    return { base: why, branch: why };
  }
  if (down) {
    const of = (side: Side): Unavailable | null => {
      const f = down.failed[side];
      return f ? { why: "failed", ...f } : null;
    };
    return { base: of("base"), branch: of("branch") };
  }
  const frame = (side: Side): Unavailable | null => {
    const d = a.docs[side].now;
    if (!a.frames) return null;
    if (d.state === "down") return { why: "down", status: d.status, error: d.error };
    if (d.state === "quiet" && now - d.since >= SILENT_MS) return { why: "silent", since: d.since };
    return null;
  };
  return { base: frame("base"), branch: frame("branch") };
}

/**
 * The page did not open — both versions are silent or down ON IT (their documents, not the pair): not one version
 * (that one keeps its own words), not a pair that is stopped, restarting or failed (its words say so). Nothing was compared
 * on it and the files only it shows have not been seen.
 */
export const pageNotOpened = (u: Record<Side, Unavailable | null>): boolean =>
  SIDES.every((s) => u[s]?.why === "silent" || u[s]?.why === "down");

/**
 * Neither version answers — the comparison is paused as a whole: nothing is accepted then, and a merge is asked
 * about. One version down is not this (the list holds, the other still answers).
 */
export const neitherAnswers = (u: Record<Side, Unavailable | null>): boolean =>
  SIDES.every((s) => u[s] !== null);

/** The versions `unavailable` names. */
export const unavailableSides = (u: Record<Side, Unavailable | null>): Side[] =>
  SIDES.filter((s) => u[s] !== null);

/**
 * The keeper's pair as an answering event: up or not, its branch commit, and — when it is not up —
 * why, per version: the failed step and the service that is not running (a start or health step:
 * a service with a port and no live process, the branch's own services only).
 */
export function pairEvent(p: Pair): Extract<AnsweringEvent, { type: "pair" }> {
  const sha = p.sides.branch.sha;
  if (p.status === "ready") return { type: "pair", up: true, sha };
  const failed: PairDown["failed"] = {};
  if (p.status === "failed") {
    for (const side of SIDES) {
      const st = p.sides[side];
      const step = st.steps.find((s) => s.state === "failed");
      if (!step) continue;
      const dead =
        step.id === "start" || step.id === "health"
          ? Object.keys(st.ports).find((n) => !(n in st.pids) && !st.absent?.includes(n))
          : undefined;
      failed[side] = { step: step.id, service: dead ?? null, error: step.error ?? null };
    }
  }
  return { type: "pair", up: false, sha, down: { status: p.status, failed } };
}

/**
 * Why a silent version's agent did not start, by what its proxy last gave a page request: the
 * app's CSP blocks the inline config; the answer was not HTML (nothing to inject into); the agent
 * went in and still did not start; or the proxy gave no page at all (the frame went elsewhere).
 */
export type SilentReason =
  | { why: "csp"; status: number }
  | { why: "not-html"; status: number; type: string }
  | { why: "no-start"; status: number }
  | { why: "unseen" };

/**
 * What the version's proxy last gave a page request, as much of it as the silence is read from —
 * the proxy's `DocumentAnswer` (src/proxy/types.ts) extends it: the proxy builds on compare/, not
 * the other way round.
 */
export interface PageAnswer {
  status: number;
  /** Content type without parameters, lower case; "" — none. */
  type: string;
  /** The agent was injected into the page. */
  injected: boolean;
  /** The app's Content-Security-Policy does not let the agent's <script src> run. */
  cspBlocksAgent: boolean;
}

export function silentReason(a: PageAnswer | null | undefined): SilentReason {
  if (!a) return { why: "unseen" };
  if (!a.injected) return { why: "not-html", status: a.status, type: a.type };
  if (a.cspBlocksAgent) return { why: "csp", status: a.status };
  return { why: "no-start", status: a.status };
}
