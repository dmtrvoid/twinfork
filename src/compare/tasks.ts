// The tasks of a review on the comparison screen: a task
// names its element as an external tool saw it on main (a CSS selector, a text, a box). On the page of the task,
// once both versions are compared, the element is found on BASE — where the tool's selector still holds — and
// becomes an anchor; the list entries at that element are the task's link: what the branch did about
// it. The session only hands messages through. The binder
// keeps the task's words too and builds its card on the site: the session only picks a task and sends the focus.
import { describeSubject, isTask, taskFound } from "../review/subject.js";
import { agentStateOf, taskText } from "../review/thread.js";
import type { ReviewItem, SeenUpdate, TaskLink, TaskSubject } from "../review/types.js";
import type { TaskPage } from "../tasks/types.js";
import { normText } from "../text/normalize.js";
import { TASK_TOOL } from "../text/review-words.js";
import type { Anchor, AnchorIndex } from "./anchor.js";
import type { Command } from "./engine.js";
import type { Entry } from "./list.js";
import type { ItemKind, Rect, SnapNode, TaskCard } from "./protocol.js";
import type { Screen } from "./screen.js";
import type { DiffItem } from "./types.js";

/** Where a task stands in this round: its page not compared yet, its element being looked for, linked. */
export type TaskCheck = "unchecked" | "locating" | "linked";

export interface TaskView {
  uid: string;
  /** As stored, with the link of this round once `check` is "linked". */
  task: TaskSubject;
  check: TaskCheck;
}

/** A live element entry of the page on screen, with its diff item (node indexes of the current snapshots). */
export interface LiveEntry {
  uid: string;
  kind: ItemKind;
  item: DiffItem;
}

/**
 * A task on the screen of `app`: of that app, or of no app (the tool gave no host) — or the screen's app is not known.
 * The binder links by it and the panel shows by it.
 */
export const ofApp = (page: TaskPage, app: string | null): boolean =>
  page.app === null || app === null || page.app === app;

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * The one of several nodes the selector matched: the one whose box is nearest the box the tool saw; null when
 * there is nothing to choose by (no box) or nothing matched.
 */
export function pick(
  found: readonly number[],
  nodes: readonly SnapNode[],
  rect?: Rect,
): number | null {
  if (found.length === 1) return found[0] ?? null;
  if (!found.length || !rect) return null;
  const far = (i: number) => {
    const r = nodes[i]?.rect;
    return r
      ? Math.abs(r.x - rect.x) +
          Math.abs(r.y - rect.y) +
          Math.abs(r.w - rect.w) +
          Math.abs(r.h - rect.h)
      : Number.POSITIVE_INFINITY;
  };
  return [...found].sort((a, b) => far(a) - far(b))[0] ?? null;
}

/** The text a task's element is known by: the tool's text, else a quoted part of its label (`h2 "Pricing"`). */
function knownText(t: TaskSubject): string | null {
  const quoted = /[“"]([^”"]+)[”"]/.exec(t.target.label)?.[1];
  const text = t.target.text ?? quoted;
  return text ? normText(text) : null;
}

/** The one meaningful node of the snapshot with exactly this text (own or accessible name); null — none or many. */
export function byText(nodes: readonly SnapNode[], text: string): number | null {
  const hits = nodes.filter(
    (n) => n.meaningful && (normText(n.text) === text || (n.label && normText(n.label) === text)),
  );
  return hits.length === 1 ? (hits[0]?.i ?? null) : null;
}

/**
 * The entries at the task's element (node `t` of base): a change of it or of something inside it, on either side;
 * an element added next to it (same parent on branch); a reworked or removed block it is part of (removed with
 * its block, the element changed too).
 */
export function entriesAt(
  at: { base: number; branch: number | null },
  base: AnchorIndex,
  branch: AnchorIndex,
  live: readonly LiveEntry[],
): string[] {
  const t = at.base;
  const pair = at.branch;
  return live
    .filter(({ kind, item }) => {
      const b = item.base;
      const r = item.branch;
      if (b !== undefined && base.holds(t, b)) return true;
      if (r !== undefined && pair !== null && branch.holds(pair, r)) return true;
      const sibling =
        r !== undefined && pair !== null && branch.nodes[r]?.parent === branch.nodes[pair]?.parent;
      if (kind === "added" && sibling) return true;
      return (kind === "reworked" || kind === "removed") && b !== undefined && base.holds(b, t);
    })
    .map((e) => e.uid);
}

/** The entries whose element overlaps a free-form area (a Drawbridge box), on either side. */
export function entriesIn(
  area: Rect,
  base: readonly SnapNode[],
  branch: readonly SnapNode[],
  live: readonly LiveEntry[],
): string[] {
  const hit = (nodes: readonly SnapNode[], i: number | undefined) => {
    const r = i === undefined ? undefined : nodes[i]?.rect;
    return !!r && overlaps(r, area);
  };
  return live
    .filter(({ item }) => hit(base, item.base) || hit(branch, item.branch))
    .map((e) => e.uid);
}

/** The changes of a task's link as its card lists them, as their rows say: «Label  before → after», else the title. */
function foundAt(
  uids: readonly string[],
  entry: (uid: string) => Entry | undefined,
): TaskCard["found"] {
  return uids.flatMap((uid) => {
    const e = entry(uid);
    if (!e) return [];
    const d = describeSubject(e);
    return [d.change ? { label: d.subtitle, ...d.change } : { label: d.title }];
  });
}

export class TaskBinder {
  private tasks = new Map<string, TaskSubject>();
  /** Each task's words and where the agent stands with it, as the review keeps them: its card on the site. */
  private words = new Map<string, Pick<TaskCard, "text" | "agent">>();
  private round = 0;
  /** This round: the base seq a task's selector was sent with (its answer is awaited). */
  private asked = new Map<string, number>();
  /**
   * This round: the task's element on base, once looked for, and the base seq it was looked for in; null — not
   * found (or an area). Not found is looked for again in a newer snapshot: the element may come with an action (a
   * dialog, an expanded block); a found one stays.
   */
  private anchors = new Map<string, { anchor: Anchor | null; fit: TaskLink["fit"]; seq: number }>();
  /** Tasks whose link changed since `drain`. */
  private dirty = new Set<string>();
  /** Tasks whose link `drain` gave and the keeper has not answered: a lost one goes again (`failed`). */
  private flying = new Set<string>();

  constructor(private screen: Screen) {}

  /**
   * The review's items — its tasks are taken, with their words; a new round looks for every element again. A link
   * not yet drained, or drained and not answered by the keeper, survives.
   */
  setTasks(items: readonly ReviewItem[], round: number): void {
    if (round !== this.round) {
      this.round = round;
      this.asked.clear();
      this.anchors.clear();
    }
    const next = new Map<string, TaskSubject>();
    this.words.clear();
    for (const i of items) {
      const t = i.subject;
      if (!isTask(t)) continue;
      const own = this.dirty.has(t.uid) || this.flying.has(t.uid);
      const mine = own ? this.tasks.get(t.uid)?.link : undefined;
      next.set(t.uid, mine ? { ...t, link: mine } : t);
      this.words.set(t.uid, { text: taskText(i), agent: agentStateOf(i) ?? undefined });
    }
    this.tasks = next;
  }

  /** The review has this task. */
  has(uid: string | null): uid is string {
    return uid !== null && this.tasks.has(uid);
  }

  /** The page the task was set on; undefined — no such task. */
  pageOf(uid: string): string | undefined {
    return this.tasks.get(uid)?.page.path;
  }

  /**
   * The task's card on the site: its number among the tasks, the tool, its words, and what the comparison found at
   * its element — the changes of its link as their rows say them (`entry` finds an entry of the list); null — no
   * such task.
   */
  card(uid: string, entry: (uid: string) => Entry | undefined): TaskCard | null {
    const views = this.views;
    const k = views.findIndex((v) => v.uid === uid);
    const view = views[k];
    const words = this.words.get(uid);
    if (!view || !words) return null;
    const found = view.check === "linked" ? taskFound(view.task) : null;
    return {
      n: k + 1,
      tool: TASK_TOOL[view.task.source],
      ...words,
      found: found === "changed" ? foundAt(view.task.link?.entries ?? [], entry) : [],
      // With no change to list the card says what was compared; not linked — nothing.
      ...(found === "nothing" || found === "rewritten" ? { none: found } : {}),
    };
  }

  /**
   * Both versions are compared on `path` (of app `app`): the tasks of this page are linked; those whose element
   * is neither found nor looked for in this snapshot of base send their selectors to base.
   */
  see(path: string, app: string | null, live: readonly LiveEntry[]): Command[] {
    const base = this.screen.get("base");
    if (!base || !this.screen.compared) return [];
    const queries: Array<{ id: string; css: string }> = [];
    for (const t of this.tasks.values()) {
      if (t.page.path !== path || !ofApp(t.page, app)) continue;
      if (!this.lookedFor(t.uid, base.seq)) {
        if (t.target.css) {
          if (this.asked.get(t.uid) !== base.seq) {
            this.asked.set(t.uid, base.seq);
            queries.push({ id: t.uid, css: t.target.css });
          }
          continue;
        }
        this.withoutSelector(t, base.nodes, base.seq);
      }
      this.link(t, live);
    }
    return queries.length
      ? [{ side: "base", msg: { type: "locate", seq: base.seq, queries } }]
      : [];
  }

  /**
   * Base answered: the nodes each selector matched in its snapshot `seq`. `live` null — the list does not compare
   * now (held, paused, not listed): the element is kept, the link waits for the next `see`.
   */
  located(
    seq: number,
    found: ReadonlyArray<{ id: string; i: number[] }>,
    live: readonly LiveEntry[] | null,
  ) {
    const base = this.screen.get("base");
    const index = this.screen.anchors("base");
    if (!base || !index || base.seq !== seq || !this.screen.compared) {
      // A newer snapshot is on screen: ask again at the next look.
      for (const f of found) this.asked.delete(f.id);
      return;
    }
    for (const f of found) {
      const t = this.tasks.get(f.id);
      if (!t || this.lookedFor(t.uid, seq)) continue;
      const i = pick(f.i, base.nodes, t.target.rect);
      if (i !== null) this.anchors.set(t.uid, { anchor: index.anchorOf(i), fit: "css", seq });
      else this.withoutSelector(t, base.nodes, seq);
      if (live) this.link(t, live);
    }
  }

  /**
   * Both versions are on `path`, but the page is not compared element by element (rewritten and not shown in
   * full, or new on branch): its tasks with no change linked this round say so — no selector is sent, a change
   * already found this round stays.
   */
  unlisted(path: string, app: string | null): void {
    if (!this.screen.compared) return;
    for (const t of this.tasks.values()) {
      if (t.page.path !== path || !ofApp(t.page, app)) continue;
      if (t.link?.round === this.round && t.link.entries.length) continue;
      const found = this.anchors.get(t.uid);
      this.put(t, {
        round: this.round,
        anchor: found?.anchor ?? null,
        fit: found?.fit ?? "none",
        entries: [],
        compared: "rewritten",
      });
    }
  }

  /** The task's element is found this round, or looked for in base's snapshot `seq` and not found. */
  private lookedFor(uid: string, seq: number): boolean {
    const found = this.anchors.get(uid);
    return !!found && (found.anchor !== null || found.seq === seq);
  }

  /** The selector is missing or matched nothing in base's snapshot `seq`: the element by its text, else none. */
  private withoutSelector(t: TaskSubject, nodes: readonly SnapNode[], seq: number) {
    const text = knownText(t);
    const i = text ? byText(nodes, text) : null;
    const index = this.screen.anchors("base");
    const anchor = i !== null && index ? index.anchorOf(i) : null;
    this.anchors.set(t.uid, { anchor, fit: anchor ? "text" : "none", seq });
  }

  /** The task's link from the current snapshots, joined with what this round already linked. */
  private link(t: TaskSubject, live: readonly LiveEntry[]) {
    const found = this.anchors.get(t.uid);
    const indexes = this.screen.anchorsOfBoth();
    if (!found || !indexes) return;
    let now: string[] = [];
    const at = this.at(t.uid);
    if (at) now = entriesAt(at, indexes.base, indexes.branch, live);
    else if (!found.anchor && !t.target.css && t.target.rect) {
      now = entriesIn(t.target.rect, indexes.base.nodes, indexes.branch.nodes, live);
    }
    const before = t.link?.round === this.round ? t.link.entries : [];
    const entries = [...new Set([...before, ...now])];
    this.put(t, { round: this.round, anchor: found.anchor, fit: found.fit, entries });
  }

  /** The task's new link, for the keeper too once it differs from the one it has. */
  private put(t: TaskSubject, link: TaskLink) {
    if (JSON.stringify(link) === JSON.stringify(t.link)) return;
    this.tasks.set(t.uid, { ...t, link });
    this.dirty.add(t.uid);
  }

  /**
   * Tasks whose link changed since the last call, for the pair keeper; in flight until the keeper's answer comes
   * back through `sent` / `failed`.
   */
  drain(): TaskSubject[] {
    const out = [...this.dirty].flatMap((uid) => this.tasks.get(uid) ?? []);
    for (const t of out) this.flying.add(t.uid);
    this.dirty.clear();
    return out;
  }

  /** The keeper took an update: it has the task links it carried. */
  sent(update: SeenUpdate) {
    for (const uid of tasksOf(update)) this.flying.delete(uid);
  }

  /** An update did not reach the keeper: the task links it carried go again with the next `drain`. */
  failed(update: SeenUpdate) {
    for (const uid of tasksOf(update)) {
      if (this.flying.delete(uid) && this.tasks.has(uid)) this.dirty.add(uid);
    }
  }

  /** Every task and where it stands this round. */
  get views(): TaskView[] {
    return [...this.tasks.values()].map((task) => ({
      uid: task.uid,
      task,
      // A link of this round made in another tab counts: the store has it.
      check:
        task.link?.round === this.round
          ? "linked"
          : this.asked.has(task.uid)
            ? "locating"
            : "unchecked",
    }));
  }

  /** The task's element in `side`'s current snapshot (the frame on the site); null — not on screen. */
  nodeOf(uid: string, side: "base" | "branch"): number | null {
    return this.at(uid)?.[side] ?? null;
  }

  /**
   * The task's element in the current snapshots: on base by its anchor (found here, or the stored link's — a
   * link another tab made), on branch its pair; null — not on screen.
   */
  private at(uid: string): { base: number; branch: number | null } | null {
    // Looked for here and not found (null) is an answer: the stored link counts only when not looked for yet.
    const anchor = this.anchors.has(uid)
      ? this.anchors.get(uid)?.anchor
      : this.tasks.get(uid)?.link?.anchor;
    const seq = this.screen.seqOf("base");
    const found = anchor ? this.screen.anchors("base")?.resolve(anchor) : null;
    if (!found || seq === null) return null;
    return { base: found.i, branch: this.screen.pairOf("base", seq, found.i) };
  }
}

/** The uids of the tasks an update carries. */
const tasksOf = (u: SeenUpdate): string[] =>
  (u.upsert ?? []).flatMap((s) => (isTask(s) ? [s.uid] : []));
