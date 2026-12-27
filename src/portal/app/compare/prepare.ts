// What the agent's window shows until the review is ready (PreparePanel.tsx): the pair's state, the branch's telling and
// whether an agent is on the branch — in; the steps and «ready» — out. The one mapping, pure, tested in prepare.test.ts.
import type { WakeState } from "../../../adapters/types.js";
import type { ReasonsFile } from "../../../reasons/types.js";
import type { Led } from "../../../reasons/way.js";
import { untoldOf } from "../../../review/told.js";
import { failingTitle } from "../../../text/failing-words.js";
import { PREPARE } from "../../../text/prepare-words.js";
import { AGENT_STOPPED_AFTER_MS, TELLING_WAIT_MS } from "../../../text/rules.js";
import type { Pair } from "../../../types.js";
import type { AgentHere, NoTelling } from "../../keeper";
import { currentStep, dur, SIDE_NAMES, STEP_NAMES, startedAt, upIn } from "../pairs/format";

/** What the keeper says of the branch's telling (`GET reasons`), as far as the steps need it. */
export interface Telling {
  told: {
    by: "agent" | "model";
    changes: number;
    parts: number;
    pieces: number;
    untold: number;
  } | null;
  /** The project's reasons mode is off: nobody's telling will come. */
  off?: boolean;
  /** An agent's shell started the review then (ms): its telling is on the way, whether or not a session of it is known. */
  awaited?: number;
  /** The agent it is awaited of has stopped, as far as the keeper knows, then (ms). */
  stopped?: number;
  /** Why the agent's own file is not taken. */
  broken?: string;
}

export function tellingFrom(r: ReasonsFile | NoTelling): Telling {
  if (!("version" in r))
    return {
      told: null,
      ...(r.off ? { off: true } : {}),
      ...(r.awaited === undefined ? {} : { awaited: r.awaited }),
      ...(r.stopped === undefined ? {} : { stopped: r.stopped }),
      ...(r.error ? { broken: r.error } : {}),
    };
  return {
    told: {
      by: r.by.who,
      changes: r.reasons.length,
      parts: r.reasons.reduce((n, x) => n + (x.parts?.length ?? 0), 0),
      pieces: r.fragments.length,
      untold: untoldOf(r).length,
    },
  };
}

/** An agent's session is on the branch now. One that ended and could be continued (`start`) explains nothing by itself. */
export const agentConnected = ({ state, agent }: { state: WakeState; agent?: AgentHere }) =>
  state === "waiting" || (state !== "start" && agent?.on === true);

export type StepState = "done" | "now" | "wait" | "warn" | "none";
export interface PrepareStep {
  id: "up" | "told" | "checked" | "opens";
  state: StepState;
  name: string;
  note?: string;
  /** How long it took. */
  time?: string;
  /** It goes on since then (ms): its row counts. */
  since?: number;
  /** Its state for a screen reader, where the state's own word would not be true. */
  said?: string;
}

export type Prepare =
  /** The review is not coming up by itself (a failed start, a stopped one): its status, as everywhere. */
  | { view: "status" }
  /** Both versions are up and the keeper has not said the rest yet: a moment, no panel to flash. */
  | { view: "loading" }
  /**
   * `stopped` — both versions are up and the agent stopped before it explained them: the review does not come by itself, the
   * person reads why and opens it. `until` — when time alone changes the panel next: it is to be drawn anew then.
   */
  | { view: "panel"; ready: boolean; stopped?: true; steps: PrepareStep[]; until?: number };

/** The ways to the agent's changes tried out of sight (way-check.ts): since when, and — once each is told — what came of them. */
export interface Opening {
  /** Absent — there was nothing to try, or it was tried before this window. */
  since?: number;
  led?: readonly Led[];
  /** When the last of them was told. */
  till?: number;
}

export interface PrepareFacts {
  pair: Pick<Pair, "status" | "sides">;
  /** null — the keeper has not answered yet; so is `agent`. */
  telling: Telling | null;
  agent: boolean | null;
  /** null — not begun; "asked" — the keeper has not said yet whether they were tried before, and no panel is drawn. */
  opening: Opening | "asked" | null;
  now: number;
}

export const isDown = (pair: Pick<Pair, "status">): boolean =>
  pair.status === "failed" || pair.status === "stopped";

/** Since when an explanation is waited for: the versions up, or the agent's own start of the review — the later. */
function waitedSince(pair: PrepareFacts["pair"], telling: Telling | null): number | null {
  const start = startedAt(pair);
  const took = upIn(pair);
  const up = start !== null && took !== null ? start + took : null;
  const asked = telling?.awaited ?? null;
  return up === null && asked === null ? null : Math.max(up ?? 0, asked ?? 0);
}

export function prepareOf({ pair, telling, agent, opening, now }: PrepareFacts): Prepare {
  if (isDown(pair)) return { view: "status" };
  const up = pair.status === "ready";
  const told = telling?.told ?? null;
  // Is an explanation on the way? An agent's shell started the review, or an agent's session is on the branch; null —
  // not known yet.
  const expected =
    told || telling?.off
      ? false
      : telling?.awaited !== undefined
        ? true
        : telling && agent !== null
          ? agent
          : null;
  if (up && (expected === null || opening === "asked")) return { view: "loading" };
  // Not every agent is seen to stop, and one that works may never explain: the wait has an end, counted once the versions
  // are up.
  const since = waitedSince(pair, telling);
  const until = up && expected && since !== null ? since + TELLING_WAIT_MS : null;
  const late = until !== null && now >= until;
  // Told, or nobody will tell it (any more); null — not known yet.
  const settled = expected === null ? null : !expected || late;
  const said =
    settled === false && telling?.stopped !== undefined
      ? telling.stopped + AGENT_STOPPED_AFTER_MS
      : null;
  const stopped = said !== null && now >= said;
  const next = [...(late ? [] : [until]), ...(stopped ? [] : [said])].filter((at) => at !== null);
  return {
    view: "panel",
    // An agent's changes are tried before the word «ready»; of a telling with no ways to try there is nothing to wait for.
    ready:
      up &&
      settled === true &&
      (told?.by !== "agent" || (opening !== null && opening !== "asked" && !!opening.led)),
    ...(up && stopped ? { stopped } : {}),
    steps: [
      upStep(pair),
      ...toldSteps(telling, {
        settled,
        late,
        // Told in parallel with the versions coming up, from the agent's own word; with none, the wait is the review's.
        since: telling?.awaited ?? startedAt(pair),
        stopped: stopped ? telling?.stopped : undefined,
        opening: up && opening !== "asked" ? opening : null,
      }),
    ],
    ...(next.length ? { until: Math.min(...next) } : {}),
  };
}

function upStep(pair: PrepareFacts["pair"]): PrepareStep {
  const step = { id: "up", name: PREPARE.up.name } as const;
  if (pair.status === "ready") {
    const fails = failingTitle({
      base: pair.sides.base.failing,
      branch: pair.sides.branch.failing,
    });
    const took = upIn(pair);
    return {
      ...step,
      state: fails ? "warn" : "done",
      note: fails ?? PREPARE.up.note,
      ...(took === null ? {} : { time: dur(took) }),
    };
  }
  const at = currentStep(pair);
  const since = startedAt(pair);
  return {
    ...step,
    state: "now",
    note: at ? `${SIDE_NAMES[at.side]} · ${STEP_NAMES[at.id].toLowerCase()}` : PREPARE.up.note,
    ...(since === null ? {} : { since }),
  };
}

function toldSteps(
  telling: Telling | null,
  {
    settled,
    late,
    since,
    stopped,
    opening,
  }: {
    settled: boolean | null;
    late: boolean;
    since: number | null;
    stopped?: number;
    opening: Opening | null;
  },
): PrepareStep[] {
  const { told: words, checked, opens } = PREPARE;
  const told = telling?.told;
  const broken = telling?.broken ? { note: words.broken(telling.broken) } : {};
  if (told)
    return [
      {
        id: "told",
        state: "done",
        name: told.by === "agent" ? words.byAgent : words.byModel,
        note: words.count(told.changes, told.parts),
      },
      {
        id: "checked",
        state: told.untold ? "warn" : "done",
        name: checked.name,
        note: told.untold ? checked.untold(told.untold) : checked.all(told.pieces),
      },
      ...(told.by === "agent" ? [opensStep(opening)] : []),
    ];
  // Nobody tells it: there is no explanation to check.
  if (settled)
    return [{ id: "told", state: "none", name: late ? words.late : words.nobody, ...broken }];
  const waits: PrepareStep[] = [
    { id: "checked", state: "wait", name: checked.name },
    { id: "opens", state: "wait", name: opens.name },
  ];
  if (stopped !== undefined)
    return [
      {
        id: "told",
        state: "warn",
        name: words.stopped,
        note: words.stoppedNote,
        ...(since === null || stopped < since ? {} : { time: dur(stopped - since) }),
        ...broken,
      },
      ...waits,
    ];
  return [
    {
      id: "told",
      state: settled === null ? "wait" : "now",
      name: words.now,
      note: words.nowNote,
      ...(settled === null || since === null ? {} : { since }),
      ...broken,
    },
    ...waits,
  ];
}

/** Whether each change opens by itself: said of all of them only when every way led to its place. */
function opensStep(opening: Opening | null): PrepareStep {
  const words = PREPARE.opens;
  const step = { id: "opens", name: words.name } as const;
  if (!opening) return { ...step, state: "wait" };
  const { led, since, till } = opening;
  if (!led)
    return { ...step, state: "now", note: words.now, ...(since === undefined ? {} : { since }) };
  const count = (what: Led) => led.filter((x) => x === what).length;
  const time = till === undefined || since === undefined ? {} : { time: dur(till - since) };
  const reached = count("reached");
  if (reached === led.length) return { ...step, state: "done", note: words.all(reached), ...time };
  const [missed, unwayed, unchecked] = [count("missed"), count("unwayed"), count("unchecked")];
  return {
    ...step,
    // Not checked is no failure, and there is nothing in it for the person to do.
    ...(missed || unwayed ? { state: "warn" } : { state: "none", said: words.partly }),
    name: words.some(reached, led.length),
    note: [
      ...(missed ? [words.missed(missed)] : []),
      ...(unwayed ? [words.unwayed(unwayed)] : []),
      ...(unchecked ? [words.unchecked(unchecked)] : []),
    ].join(" · "),
    ...time,
  };
}
