// The search's hands in the portal's page: it asks the keeper what to open next (search.ts), opens it in both versions out of
// sight (frames.ts), compares (judge.ts) and tells. One record at a time, and none while the person is busy: the versions'
// servers are theirs. The screen starts it and stops it; it draws nothing.
import type { BranchMap } from "../../branchmap/types.js";
import type { Snapshot } from "../../compare/protocol.js";
import { linksOf, tabsOf } from "../../compare/session.js";
import type { SearchApp } from "../../compare/view.js";
import type { Side } from "../../types.js";
import type { PlacesClient } from "../client.js";
import { type Judged, judge, notItself } from "../judge.js";
import type { Instance, SearchTask, TaskDone, Unread } from "../types.js";
import { type FrameHost, HiddenFrames } from "./frames.js";

/** The files of the branch map and the folders of the web apps, as they are now (`BranchMap`). */
type CodeMap = Pick<BranchMap, "files" | "apps">;

export interface RunnerDeps extends FrameHost {
  client: PlacesClient;
  map(): Promise<CodeMap>;
}

export class PlaceRunner {
  private readonly frames: HiddenFrames;
  /** The search going on; a newer one, or a stop, ends it. */
  private going = 0;

  constructor(private readonly deps: RunnerDeps) {
    this.frames = new HiddenFrames(deps);
  }

  /** Look for the records of the place (`EditPlace.key`), a portion; settles when it is over or stopped. */
  async search(place: string): Promise<void> {
    const mine = ++this.going;
    this.frames.close();
    const { client, pair } = this.deps;
    // First the ports: with the pair down there is nothing to look in, and no record is to be called unreadable for it.
    const { apps } = await client.ports(pair);
    if (mine !== this.going) return;
    await client.search(pair, place);
    const map = await this.deps.map();
    let done: TaskDone | undefined;
    while (mine === this.going) {
      await this.frames.quiet();
      if (mine !== this.going) return;
      const { task } = await client.next(pair, done);
      // Stopped while the keeper answered: its task is nobody's, no page is opened for it.
      if (!task || mine !== this.going) return;
      done = await this.perform(task, apps, map);
    }
  }

  /** The person begins to act: the pages open now wait for them. */
  yield(): void {
    this.frames.yield();
  }

  /** The search stops now; what it found stays known. */
  async stop(): Promise<void> {
    this.going++;
    this.frames.close();
    await this.deps.client.search(this.deps.pair, null);
  }

  private async perform(
    task: SearchTask,
    apps: readonly SearchApp[],
    map: CodeMap,
  ): Promise<TaskDone> {
    const { n } = task;
    // A place whose app is not known is looked for only where there is no other app to mistake it for.
    const app = task.app ? apps.find((a) => a.service === task.app) : apps.length === 1 && apps[0];
    if (!app) return { n, unread: "error", links: [] };
    const look = (side: Side) => this.frames.look({ app, side }, task.path);
    const both = [look("base"), look("branch")];
    const [base, branch] = await Promise.all(both);
    if (!base || !branch || typeof base === "string" || typeof branch === "string") {
      const why: Unread = base === "error" || branch === "error" ? "error" : "slow";
      return { n, unread: why, links: [] };
    }
    const links = linksIn([branch.snapshot, base.snapshot]);
    if (task.kind === "list") return { n, links };
    const folders = map.apps;
    const code = { files: map.files, app: folders ? { service: app.service, folders } : null };
    const judged: Judged | { unread: Unread } = judge(base, branch, code);
    if ("unread" in judged) return { n, links, unread: judged.unread };
    const tabs = tabsOf(branch.snapshot).some((t) => !t.selected) ? { tabs: true as const } : {};
    if (!judged.entries.length) return { n, links, entries: [], ...tabs };
    // Something differs: base once more, so that what changes by itself is not called the branch's.
    const again = await look("base");
    const proved =
      typeof again === "string" ? null : notItself(judged.entries, base.snapshot, again.snapshot);
    return proved ? { n, links, entries: proved, ...tabs } : { n, links, unread: "slow" };
  }
}

/** The links of the pages, each once. */
function linksIn(pages: readonly Snapshot[]): Instance[] {
  const out = new Map<string, Instance>();
  for (const { path, text } of pages.flatMap((s) => linksOf(s)))
    if (!out.get(path)?.text) out.set(path, { path, text });
  return [...out.values()];
}
