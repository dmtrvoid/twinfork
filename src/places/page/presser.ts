// The walk by buttons, in the portal's page: it opens the app out of sight in both versions (frames.ts), presses what
// src/places/press.ts says next, compares, and asks the keeper whose change the state shows. Several states at once, none while
// the person is busy. What base cannot follow is pressed in the branch alone. It ends when every edit looked for has a way,
// when nothing is left to press, or after its share of presses and time. «done» says it left nothing unlooked: one whose share
// ran out, that could not look at a state or had no app to walk is «stopped» — more may be behind (sought.ts).
import type { BranchMap } from "../../branchmap/types.js";
import { diffSnapshots } from "../../compare/diff.js";
import { howDrawn } from "../../compare/drawn-how.js";
import type { Entry } from "../../compare/list.js";
import type { Pressed } from "../../compare/protocol.js";
import type { SearchApp } from "../../compare/view.js";
import { isPackageFile, Locator } from "../../data/locate.js";
import type { FrontFacts } from "../../data/types.js";
import type { Side } from "../../types.js";
import type { PlacesClient } from "../client.js";
import { type Code, judge, notItself } from "../judge.js";
import { type PressStep, type PressTask, PressWalk } from "../press.js";
import type { PressLook, PressSearch, SaidWord } from "../types.js";
import { type FrameHost, HiddenFrames } from "./frames.js";

/** States looked at at once: each is a page of either version on the person's machine. */
const AT_ONCE = 3;
const PRESSES_MAX = 300;
/** Of the walk's own time: waiting for the person is not counted. */
const WALK_MS = 60_000;
const WAIT_MS = 300;
/** New words told of one state: a screen of text says what it is by far fewer. */
const WORDS_MAX = 300;

export interface PresserDeps extends FrameHost {
  client: PlacesClient;
  map(): Promise<Pick<BranchMap, "files" | "apps">>;
  /** The edits (uids) still looked for. */
  wanted(): ReadonlySet<string>;
}

/** A button to press, with the page base was left on when it can go no further. */
interface Job extends PressTask {
  base?: Pressed;
}

export class Presser {
  private readonly frames: HiddenFrames;
  /** The walk going on; a newer one, or a stop, ends it. */
  private going = 0;
  private now: PressSearch | null = null;

  constructor(private readonly deps: PresserDeps) {
    this.frames = new HiddenFrames(deps);
  }

  /** Walk the app from `path`; settles when it is over or stopped. */
  async walk(sha: string, app: string | null, path: string): Promise<void> {
    const mine = ++this.going;
    this.frames.close();
    const { client, pair } = this.deps;
    // The walk this one takes over from tells nothing more: it did not end.
    if (this.now?.state === "looking")
      void client.pressed(pair, { ...this.now, state: "stopped" }).catch(() => {});
    const walk: PressSearch = { sha, app, path, state: "looking", tried: 0 };
    this.now = walk;
    const tell = (look?: PressLook) => client.pressed(pair, { ...walk }, look);
    await tell();
    const open = () => mine === this.going;
    try {
      const { apps } = await client.ports(pair);
      const at = app
        ? apps.find((a) => a.service === app)
        : apps.length === 1
          ? apps[0]
          : undefined;
      const map = await this.deps.map();
      const whole =
        !!at &&
        open() &&
        (await this.press(new Walk(this.frames, at, path, map, open), walk, tell, open));
      walk.state = whole ? "done" : "stopped";
    } catch {
      // The versions or the keeper went away: what was found stays, and nothing is said of the rest.
      walk.state = "stopped";
    }
    if (!open()) return;
    this.frames.close();
    this.now = walk;
    await tell();
  }

  private async press(
    states: Walk,
    walk: PressSearch,
    tell: (look: PressLook) => Promise<{ shows: string[] }>,
    open: () => boolean,
  ): Promise<boolean> {
    const found = new Set<string>();
    const left = () => [...this.deps.wanted()].some((uid) => !found.has(uid));
    let spent = 0;
    let over = false;
    const hand = async () => {
      for (;;) {
        await this.frames.quiet();
        if (!open() || !left()) return;
        if (spent > WALK_MS || walk.tried >= PRESSES_MAX) {
          over = true;
          return;
        }
        const job = states.next();
        if (!job) {
          if (!states.going) return;
          await sleep(WAIT_MS / 3);
          continue;
        }
        const [t0, idle] = [performance.now(), this.frames.idle];
        if (job.steps.length) walk.tried++;
        const look = await states.take(job);
        spent += (performance.now() - t0 - (this.frames.idle - idle)) / AT_ONCE;
        if (!open()) return;
        // The page itself did not open: there is nothing to press, and nothing to say was looked through.
        if (!look && !job.steps.length) throw new Error("the app did not open");
        const { shows } = look ? await tell(look) : { shows: [] };
        for (const uid of shows) found.add(uid);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, hand));
    return !over && !states.missed;
  }

  /** The person begins to act: the pages open now wait for them. */
  yield(): void {
    this.frames.yield();
  }

  /** The commit it walked is gone: it ends, and is told to nobody. */
  cancel(): void {
    this.going++;
    this.now = null;
    this.frames.close();
  }

  /** The walk stops now; what it found stays known. */
  async stop(): Promise<void> {
    if (this.now?.state !== "looking") return;
    this.going++;
    this.frames.close();
    this.now = { ...this.now, state: "stopped" };
    await this.deps.client.pressed(this.deps.pair, this.now);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One walk: the states it came to, and what each showed. */
class Walk {
  private readonly buttons = new PressWalk();
  private jobs: Job[] = [{ steps: [] }];
  /** Where base stood when it could go no further, by the steps that led there. */
  private readonly stood = new Map<string, Pressed>();
  /** Differences told already: a tab that came is in every state. */
  private readonly told = new Set<string>();
  /** What a state both versions have drew: on a screen the branch alone has it is nothing new (as `drawnBetter` keeps it). */
  private readonly compared = new Set<string>();
  /** Looks taken and not over: what they come to may have buttons of its own. */
  going = 0;
  /** A state it came to was not looked at: a version did not answer, or what differs there could not be told. */
  missed = false;

  private readonly code: Code;
  private readonly changed: (served: string) => boolean;

  constructor(
    private readonly frames: HiddenFrames,
    private readonly app: SearchApp,
    private readonly path: string,
    { files, apps }: Pick<BranchMap, "files" | "apps">,
    private readonly open: () => boolean,
  ) {
    this.code = { files, app: apps ? { service: app.service, folders: apps } : null };
    const locator = new Locator(files, this.code.app);
    this.changed = (served) => locator.fileAt(served) !== undefined;
  }

  next(): Job | null {
    const job = this.jobs.shift();
    if (job) return job;
    const task = this.buttons.next();
    const before = task && this.stood.get(keyOf(task.steps.slice(0, -1)));
    return task && (before ? { ...task, base: before } : task);
  }

  async take(job: Job): Promise<PressLook | null> {
    this.going++;
    try {
      const look = await this.look(job);
      if (!look) this.missed = true;
      return look;
    } finally {
      this.going--;
    }
  }

  private async look({ steps: asked, file, base: before }: Job): Promise<PressLook | null> {
    const way = asked.map((s) => s.step);
    const press = (side: Side) => this.frames.press({ app: this.app, side }, this.path, way);
    let [base, branch] = await Promise.all([before ?? press("base"), press("branch")]);
    // Base has the button, by what its page showed, and did not press it: it was slow. Once more, else nothing is known.
    const slow = () =>
      !before && !asked.at(-1)?.alone && typeof base !== "string" && base.failed !== undefined;
    if (slow() && this.open()) base = await press("base");
    if (slow()) return null;
    if (typeof base === "string" || typeof branch === "string") return null;
    if (branch.failed !== undefined) return null;
    const beyond = !!before || base.failed !== undefined;
    // Whether base can take the last button is what it did, not what the snapshots paired.
    const steps = asked.map(({ alone, ...s }, i): PressStep => {
      const only = i === asked.length - 1 ? beyond : alone;
      return only ? { ...s, alone: true } : s;
    });
    const { stopped } = branch;
    // What the button would have done nobody saw: the page is as it was, or shows its own failure.
    // With no button pressed it is the page itself that was not seen.
    if (stopped && !steps.length) this.missed = true;
    if (stopped)
      return {
        steps,
        entries: [],
        alone: { components: [], elements: [] },
        kept: stopped,
        ...(file ? { file } : {}),
      };
    if (beyond) this.stood.set(keyOf(steps), base);
    const diff = diffSnapshots(base.snapshot, branch.snapshot);
    const { facts } = branch;
    const written = new Map(
      (facts?.places ?? []).flatMap((p) => p.nodes.map((i) => [i, p.file] as const)),
    );
    this.buttons.arrived({
      steps,
      branch: branch.snapshot,
      paired: beyond ? null : new Set(diff.pairs.map(([, b]) => b)),
      fileOf: (i) => written.get(i),
      changed: this.changed,
      clicked: new Set(branch.clicked),
    });
    const drew = facts
      ? howDrawn(
          {
            components: facts.comps.flatMap(({ name, src }) =>
              src?.file.startsWith("/") && !src.unmapped
                ? [{ file: src.file, name, line: src.line }]
                : [],
            ),
            elements: (facts.places ?? []).map(({ nodes: _nodes, ...p }) => p),
          },
          { side: "branch", diff, nodes: branch.snapshot.nodes, front: facts, beyond },
        )
      : [];
    const kept = drew.find((r) => r.how === "kept");
    for (const x of [...(kept?.components ?? []), ...(kept?.elements ?? [])])
      this.compared.add(JSON.stringify(x));
    const alone = drew.find((r) => r.how === "alone");
    const own = <T extends { file: string }>(all: readonly T[] = []) =>
      all.filter((x) => this.changed(x.file) && !this.compared.has(JSON.stringify(x)));
    // Two different screens have no difference to tell: what is new of them, `alone` says.
    const entries =
      diff.state === "normal" ? await this.entriesOf(steps, base, branch, beyond) : [];
    const words = this.wordsOf(base, branch);
    const differs = beyond || diff.state === "rewritten" || entries.length > 0;
    return {
      steps,
      entries,
      alone: { components: own(alone?.components), elements: own(alone?.elements) },
      ...(words.length ? { words } : {}),
      ...(differs && branch.ran?.length ? { ran: branch.ran } : {}),
    };
  }

  /** The words on this page base's does not show, each with the file of the component that draws it; not those told before. */
  private wordsOf(base: Pressed, { snapshot, facts }: Pressed): SaidWord[] {
    if (!facts) return [];
    const there = new Set(base.snapshot.nodes.flatMap((n) => (n.visible ? n.text : [])));
    const out: SaidWord[] = [];
    for (const [i, { visible, text }] of snapshot.nodes.entries()) {
      if (out.length >= WORDS_MAX) break;
      if (!visible || text.length < 3 || there.has(text)) continue;
      const file = drawnBy(facts, i);
      const key = `${file}␟${text}`;
      if (!file || this.told.has(key)) continue;
      this.told.add(key);
      out.push({ file, text });
    }
    return out;
  }

  /**
   * What differs there and was not told before. Seen as soon as a page answered, a difference may be one version behind the
   * other («Loading…» beside what it loads): both are taken there once more and looked at at rest, and what differs then is
   * it — less what base itself says otherwise the second time.
   */
  private async entriesOf(
    steps: PressStep[],
    base: Pressed,
    branch: Pressed,
    beyond: boolean,
  ): Promise<Entry[]> {
    const judged = judge(base, branch, this.code);
    if ("unread" in judged) return this.unjudged();
    const keyed = (e: Entry) => `${e.uid}␟${e.kind}␟${e.detail}`;
    const before = new Set(this.told);
    const untold = (e: Entry) => !before.has(keyed(e)) && !!this.told.add(keyed(e));
    const fresh = judged.entries.filter(untold);
    if (!fresh.length || beyond || !this.open()) return fresh;
    const way = steps.map((s) => s.step);
    const rested = await Promise.all(
      (["base", "branch"] as const).map((side) =>
        this.frames.press({ app: this.app, side }, this.path, way, true),
      ),
    );
    const [again, own] = rested;
    if (!again || typeof again === "string" || again.failed !== undefined) return this.unjudged();
    if (!own || typeof own === "string" || own.failed !== undefined) return this.unjudged();
    const still = judge(again, own, this.code);
    if ("unread" in still) return this.unjudged();
    return (
      notItself(still.entries.filter(untold), again.snapshot, base.snapshot) ?? this.unjudged()
    );
  }

  private unjudged(): Entry[] {
    this.missed = true;
    return [];
  }
}

/** The file, as served, of the nearest component of the project that draws a node. */
function drawnBy({ owner, comps }: FrontFacts, node: number): string | undefined {
  for (let c = owner[node] ?? -1, n = 0; c >= 0 && n <= comps.length; n++) {
    const comp = comps[c];
    if (comp?.src && !isPackageFile(comp.src.file)) return comp.src.file;
    c = comp?.parent ?? -1;
  }
  return undefined;
}

const keyOf = (steps: readonly PressStep[]): string => JSON.stringify(steps.map((s) => s.step));
