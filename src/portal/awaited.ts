// The explanations of branches that are on their way: an agent started the review with the word that its reasons follow
// (`review --reasons-follow`, `POST awaited`). Whose word it was is kept where the agent's adapter knows its own shell: that
// session's turn over, the session gone or its process gone — the agent stopped before it told the branch. Of any other agent
// only the word itself is known, and it is believed as long as the window does (`TELLING_WAIT_MS`).
// In memory: a keeper started anew has forgotten it, and the window says nobody explained the branch.
import type { TurnState } from "../adapters/types.js";
import { alive } from "../lockfile.js";

/** The session whose shell gave the word, and its process when it could be told. */
export interface TellingBy {
  session: string;
  pid: number | null;
}

interface Awaited {
  since: number;
  by: TellingBy | null;
  /** When its agent stopped; undefined — it is not known to have. */
  stopped?: number;
}

export class AwaitedTellings {
  private all = new Map<string, Awaited>();

  add(hash: string, now: number, by: TellingBy | null): void {
    this.all.set(hash, { since: now, by });
  }

  drop(hash: string): void {
    this.all.delete(hash);
  }

  of(hash: string): Readonly<Awaited> | undefined {
    return this.all.get(hash);
  }

  /**
   * The session's turn is so since `at`; `waits` — it ended, but the agent has not stopped (`Turns.end`). The reviews where that
   * is news.
   */
  turn(session: string, state: TurnState, at: number, o: { waits?: boolean; pid: number | null }) {
    return this.change(session, (a) => {
      if (state === "ended" && !o.waits) {
        if (at >= a.since) a.stopped = Math.max(at, a.stopped ?? 0);
        return;
      }
      if (o.pid !== null) a.by = { session, pid: o.pid };
      // The word of a start may come after the word of that turn's end.
      if (a.stopped !== undefined && at > a.stopped) a.stopped = undefined;
    });
  }

  /** The session is gone. */
  gone(session: string, now: number): string[] {
    return this.change(session, (a) => {
      a.stopped ??= now;
    });
  }

  /** Something was done on the branch: an agent taken for stopped has stopped no earlier than this. */
  heard(hash: string, now: number): boolean {
    const a = this.all.get(hash);
    if (a?.stopped === undefined) return false;
    a.stopped = now;
    return true;
  }

  /** The processes nobody speaks for any more; the reviews where that is news. */
  sweep(now: number): string[] {
    return [...this.all].flatMap(([hash, a]) => {
      const pid = a.by?.pid ?? null;
      if (a.stopped !== undefined || pid === null || alive(pid)) return [];
      a.stopped = now;
      return [hash];
    });
  }

  private change(session: string, change: (a: Awaited) => void): string[] {
    return [...this.all].flatMap(([hash, a]) => {
      if (a.by?.session !== session) return [];
      const was = a.stopped;
      change(a);
      return a.stopped === was ? [] : [hash];
    });
  }
}
