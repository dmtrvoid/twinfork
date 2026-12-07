// The «Decide» journal in the portal (src/compare/decide-log.ts): on the controller's clock, a
// snapshot of the screen (`selfCheckSnap`) once it has held still for SETTLE_MS; each change of «Decide» with no word of
// the person's is a line the keeper appends next to the review's draft. Read only: nothing on the screen or in the
// list changes, a failed write or check is let go (the journal is ours, the review is the person's).
import type { WroteFact } from "../../../backend/types.js";
import { type DecideLine, DecideWatch } from "../../../compare/decide-log.js";
import type { SelfCheckSnap } from "../../../compare/self-check.js";

/** How long the screen holds still (stable, the same «Decide») before its snapshot counts. */
export const SETTLE_MS = 1500;
/**
 * How often the screen is read at most: the controller's clock ticks every 250 ms, a snapshot of a long list costs; a
 * read a second apart would let a 2-second stop pass with no snapshot (the hold needs two reads SETTLE_MS apart).
 */
export const READ_MS = 500;
/** The pages passed between two snapshots remembered at most. */
const MAX_WALKED = 20;
/** The steps a line says at most. */
const MAX_STEPS = 12;

export interface DecideJournalDeps {
  /** The screen now, as the self-checks read it. */
  snap(): SelfCheckSnap;
  /** The steps of the session's journal after `t`, as the screen says them. */
  stepsAfter(t: number): string[];
  /** What the versions wrote over a span (the keeper's `POST wrote`). */
  wrote(span: { t0: number; t1: number }): Promise<WroteFact>;
  /** Append a line to the journal (the keeper's `POST review/decide-log`). */
  write(line: DecideLine): Promise<unknown>;
  now?: () => number;
}

/** What makes two snapshots the same to the journal: the place, and «Decide» as its chip counts it (the list's, if older). */
const keyOf = (s: SelfCheckSnap) =>
  JSON.stringify([
    s.epoch,
    s.app,
    s.path,
    s.decideSet
      ? [s.decideSet.units, s.decideSet.records.map((r) => [r.uid, r.standing, r.said ?? ""])]
      : s.entries.map((e) => [e.uid, e.open ?? null, e.verdict ?? "", e.said ?? ""]),
  ]);

export class DecideJournal {
  private readonly watch = new DecideWatch();
  private readonly now: () => number;
  /** The key of the screen while it holds still, and since when. */
  private held: { key: string; since: number } | null = null;
  /** The key last fed to the watch, and when its snapshot was taken. */
  private fed: { key: string; t: number } | null = null;
  /** The pages the screen stood on since the last snapshot fed, in order (the one now last). */
  private walked: string[] = [];
  /** When the screen was last read. */
  private read = -Infinity;

  constructor(private readonly deps: DecideJournalDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** One tick of the controller's clock. */
  tick(): void {
    const now = this.now();
    if (now - this.read < READ_MS) return;
    this.read = now;
    const s = this.deps.snap();
    // A page passed too quickly to be a snapshot is still a page walked: its first visit may be what changed «Decide».
    if (this.walked.at(-1) !== s.path) this.walked = [...this.walked, s.path].slice(-MAX_WALKED);
    if (s.unstable.length) {
      this.held = null;
      return;
    }
    const key = keyOf(s);
    if (this.held?.key !== key) {
      this.held = { key, since: now };
      return;
    }
    if (now - this.held.since < SETTLE_MS || this.fed?.key === key) return;
    const steps = this.deps.stepsAfter(this.fed?.t ?? now);
    // A long stretch says its last steps: the line is to find the place, not to replay the session.
    const said = steps.length > MAX_STEPS ? ["…", ...steps.slice(-MAX_STEPS)] : steps;
    const via = [...new Set(this.walked.slice(0, -1))].filter((p) => p !== s.path);
    const snap = { ...s, step: said.join(" · ") || "no step", ...(via.length ? { via } : {}) };
    this.fed = { key, t: s.t };
    this.walked = [s.path];
    // A keeper that cannot say (or a write that fails) costs a line, never the screen.
    void this.watch
      .feed(snap, this.deps.wrote)
      .then((lines) => Promise.all(lines.map((l) => this.deps.write(l).catch(() => undefined))))
      .catch(() => undefined);
  }
}
