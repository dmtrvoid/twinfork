// The turns of the agents the keeper knows of: one runs from the prompt that began it to the stop that let the agent go; and
// of a branch where none runs — when its agent stopped, if that is known. In memory, by session: a keeper started anew in the
// middle of a turn learns of it from the next word of that session only.
import type { AgentSession } from "../adapters/types.js";
import { alive } from "../lockfile.js";
import { sentAndOwed } from "../review/thread.js";
import type { ReviewFile } from "../review/types.js";
import { AGENT_TURN_QUIET_MS } from "../text/rules.js";
import type { AgentStopped, AgentTurn } from "../types.js";

type Asked = AgentTurn["asked"];

/**
 * Why a turn that begins now does. `given` — since the last turn on the branch the review gave the agent something: a Send, with
 * comments or without (only «commit your work»), or a merge a waiting session is told of. `review` — null: no review.
 */
export const askedOf = (given: boolean, review: ReviewFile | null): Asked =>
  given || (review !== null && sentAndOwed(review)) ? "review" : "chat";

interface Turn {
  since: number;
  heard: number;
  asked: Asked;
  /** The process of its session; null — its hook could not tell. */
  pid: number | null;
  /** Its agent's word has moved the review in it (`show`). */
  showed?: boolean;
}

/** A session's turn that ended on its branch. */
interface Ended {
  at: number;
  pid: number | null;
  /** It has not stopped: work of its own goes on in the background and wakes it, or its next turn began in another folder. */
  waits: boolean;
}

/** The last turn that ran on a branch and is over. */
interface Last extends Omit<AgentStopped, "start"> {
  id: string;
}

/**
 * Heard of within the limit, and its session's process is there: one that was killed says nothing. Asked at each read, one
 * syscall; a stranger that got the pid since keeps the turn no longer than the limit does.
 */
const running = (t: Turn, now: number) =>
  now < t.heard + AGENT_TURN_QUIET_MS && (t.pid === null || alive(t.pid));

export class Turns {
  private going = new Map<string, Turn>();
  /** By session, how its last turn ended. */
  private ended = new Map<string, Ended>();
  /** By branch: a session that is gone leaves it. */
  private last = new Map<string, Last>();

  constructor(private sessions: ReadonlyMap<string, Pick<AgentSession, "branch" | "agent">>) {}

  /**
   * A prompt began a turn at `at`. The hook that says so runs in the background, and one of a very short turn may come after
   * the word of that turn's end: it is no news then (false).
   */
  begin(id: string, at: number, asked: Asked, pid: number | null = null): boolean {
    if (at <= (this.ended.get(id)?.at ?? -Infinity)) return false;
    this.going.set(id, { since: at, heard: at, asked, pid });
    return true;
  }

  has(id: string): boolean {
    return this.going.has(id);
  }

  /** The agent said its code is done and the review went to it: once a turn. A turn nobody announced is not counted. */
  show(id: string): void {
    const t = this.going.get(id);
    if (t) t.showed = true;
  }

  showed(id: string): boolean {
    return this.going.get(id)?.showed === true;
  }

  /** The session itself goes on, in the process `pid` when it could tell. */
  heard(id: string, now: number, pid: number | null = null): void {
    const t = this.going.get(id);
    if (!t) return;
    t.heard = now;
    t.pid = pid ?? t.pid;
  }

  /**
   * An agent of the branch was heard, no telling which: every turn there. `sure` — it was an agent; a new commit may be the
   * person's own, and does not bring a turn back that has gone quiet. An agent taken for stopped has stopped no earlier than
   * this. True — something was there to move.
   */
  heardOn(branch: string, now: number, sure: boolean): boolean {
    const moved = this.on(branch).filter((t) => sure || running(t, now));
    for (const t of moved) t.heard = now;
    const last = this.last.get(branch);
    if (last) last.at = Math.max(last.at, now);
    return moved.length > 0 || last !== undefined;
  }

  /**
   * The turn ended at `at`; `waits` — the agent's own work goes on in the background and will wake it. True — it was going, or
   * the same turn ended before: something else held the agent then, and it went on without a word.
   */
  end(id: string, at: number, waits = false, pid: number | null = null): boolean {
    const t = this.going.get(id);
    if (t && t.since > at) return false;
    this.ended.set(id, { at, pid: pid ?? t?.pid ?? this.ended.get(id)?.pid ?? null, waits });
    const branch = this.sessions.get(id)?.branch;
    const last = branch === undefined ? undefined : this.last.get(branch);
    if (!t && last?.id === id && last.at < at) {
      last.at = at;
      return true;
    }
    if (t) this.over(id, t, at);
    return this.going.delete(id);
  }

  /** The session is gone, at `now`; asked while the keeper still knows its branch. A wait for its own work ends with it. */
  forget(id: string, now: number): void {
    const t = this.going.get(id);
    if (t) this.over(id, t, now);
    else if (this.ended.get(id)?.waits)
      for (const last of this.last.values()) if (last.id === id) last.at = Math.max(last.at, now);
    this.going.delete(id);
    this.ended.delete(id);
  }

  /**
   * The process of the session is no more in the middle of a turn, or of a wait for its own work: killed, it said nothing of it.
   * Nothing else ends a turn that is silent, or such a wait: a long build is no stop, and a stop not named does less harm than a
   * false one. A session at rest is not looked at: its chat may be open with no process.
   */
  isGone(id: string): boolean {
    const e = this.ended.get(id);
    const pid = this.going.get(id)?.pid ?? (!this.going.has(id) && e?.waits ? e.pid : null);
    return pid !== null && !alive(pid);
  }

  gone(): string[] {
    return [...new Set([...this.going.keys(), ...this.ended.keys()])].filter((id) =>
      this.isGone(id),
    );
  }

  /** The branch's turn: running while any session's is. */
  of(branch: string, now: number): AgentTurn | undefined {
    const turns = this.on(branch).filter((t) => running(t, now));
    if (!turns.length) return undefined;
    return {
      since: Math.min(...turns.map((t) => t.since)),
      asked: turns.some((t) => t.asked === "review") ? "review" : "chat",
      until: Math.max(...turns.map((t) => t.heard)) + AGENT_TURN_QUIET_MS,
    };
  }

  /**
   * A session of the branch (but for `except`) is at work, or waits for work of its own. One whose turn only went quiet is: it
   * may be at a long build.
   */
  busy(branch: string, except?: string): boolean {
    return [...this.sessions].some(
      ([id, s]) =>
        s.branch === branch && id !== except && (this.going.has(id) || this.ended.get(id)?.waits),
    );
  }

  /** The branch's last turn, known to be over, and nobody is busy there since. */
  stoppedOn(branch: string): Omit<AgentStopped, "start"> | undefined {
    const last = this.last.get(branch);
    if (!last || this.busy(branch)) return undefined;
    const { id: _, ...stopped } = last;
    return stopped;
  }

  /** Since when no session of the branch does anything: each is there and its last turn is known to be over; else undefined. */
  idleSince(branch: string): number | undefined {
    const ids = [...this.sessions].flatMap(([id, s]) => (s.branch === branch ? [id] : []));
    const ends = ids.flatMap((id) => this.ended.get(id)?.at ?? []);
    if (!ids.length || ends.length < ids.length || this.busy(branch)) return undefined;
    return Math.max(...ends, this.last.get(branch)?.at ?? 0);
  }

  private over(id: string, t: Turn, at: number): void {
    const s = this.sessions.get(id);
    if (s) this.last.set(s.branch, { id, agent: s.agent, since: t.since, asked: t.asked, at });
  }

  private on(branch: string): Turn[] {
    return [...this.going].flatMap(([id, t]) =>
      this.sessions.get(id)?.branch === branch ? [t] : [],
    );
  }
}
