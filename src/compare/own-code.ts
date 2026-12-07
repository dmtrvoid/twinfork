// Which elements the branch's own code draws: the nodes a component of a file the branch changed draws. Their own shift or size
// is a change from a few px, not a cascade (`ownGeometry`): a TV on a page lifted 5 px by its
// own file's CSS is an item, like any moved element. A node's nearest component of the project decides first; past an
// unchanged one of the project's own (a design system's `View`, a shared `Button`) the
// first changed component up counts too, unless it holds most of the page: a changed `App.tsx` does not make every node of
// the page its own. A leaf over a page's React facts (`FrontFacts`).

import { isPackageFile } from "../data/locate.js";
import type { CompFact, FrontFacts } from "../data/types.js";
import type { Side } from "../types.js";

/**
 * The nodes of each version's snapshot `seq` the branch's code draws, each with the changed file whose component draws it;
 * null — not known for that version.
 */
export type OwnCode = Record<Side, { seq: number; nodes: ReadonlyMap<number, string> } | null>;

/**
 * The snapshot nodes the branch's code draws: those whose nearest component of the project — past a package's (a prebundled
 * UI kit, a router's link) — is one `changed` says the branch changed; and those whose nearest is the project's but not
 * changed, when a changed component above it holds at most half of the page's nodes. A component with no source (a build
 * that names no file) counts as the project's. `changed` — the changed file of a component, null — not changed; each node
 * with the file of the component that made it the branch's.
 */
export function ownCodeNodes(
  front: Pick<FrontFacts, "comps" | "owner">,
  changed: (c: Pick<CompFact, "name" | "src">) => string | null,
): Map<number, string> {
  const { comps, owner } = front;
  const up = (c: number, visit: (at: number, comp: CompFact) => boolean): void => {
    let at = c;
    for (let steps = 0; at >= 0 && steps <= comps.length; steps++) {
      const comp = comps[at];
      if (!comp || visit(at, comp)) return;
      at = comp.parent;
    }
  };
  // The nodes under each component: one that holds most of the page (an app, a layout) is no element's own code.
  const under = new Array<number>(comps.length).fill(0);
  for (const c of owner)
    up(c, (at) => {
      under[at] = (under[at] ?? 0) + 1;
      return false;
    });
  const project = (comp: CompFact) => !comp.src || !isPackageFile(comp.src.file);
  // Whether a component is the branch's, asked once per component: shared ancestors are on every leaf's chain.
  const asked = new Map<number, string | null>();
  const changedAt = (at: number, comp: CompFact) => {
    if (!asked.has(at)) asked.set(at, changed(comp));
    return asked.get(at) ?? null;
  };
  const verdict = new Map<number, string | null>();
  const fileOf = (c: number): string | null => {
    const had = verdict.get(c);
    if (had !== undefined) return had;
    let own: string | null = null;
    let nearest = true;
    up(c, (at, comp) => {
      if (!project(comp)) return false;
      const file = changedAt(at, comp);
      if (file !== null) {
        own = nearest || (under[at] ?? 0) * 2 <= owner.length ? file : null;
        return true;
      }
      nearest = false;
      return false;
    });
    verdict.set(c, own);
    return own;
  };
  const out = new Map<number, string>();
  owner.forEach((c, i) => {
    const file = c >= 0 ? fileOf(c) : null;
    if (file !== null) out.set(i, file);
  });
  return out;
}

/**
 * The names a file's components go by in a build that names no file: the file's own name («RetroTV.tsx» → «RetroTV») and
 * its edit's function («RetroTVPage»), those that start in capitals.
 */
export function componentNames(path: string, fn?: string | null): string[] {
  const base =
    path
      .split("/")
      .pop()
      ?.replace(/\.(tsx|jsx|ts|js|vue|svelte)$/, "") ?? "";
  return [...new Set([base, fn ?? ""].filter((n) => /^[A-Z]/.test(n)))];
}
