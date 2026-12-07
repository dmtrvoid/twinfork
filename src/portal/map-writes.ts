// The branch map the keeper is writing into a pair's review now — its round's files and
// `comparedAt` — per pair. A GET of the map or of the review writes nothing (any page can send one), so
// once the pair is up the keeper writes the map itself, and what a reader is told does not run ahead of the review: a
// GET waits for the write going on. Up to a bound — a map that never comes holds no reader for ever.
import type { BranchMaps } from "../branchmap/service.js";
import type { Pair } from "../types.js";

/** How long a reader waits for the map being written before it answers with what there is. */
export const MAP_WAIT_MS = 10_000;

export interface MapWrites {
  /** Compute the pair's map and write it into its review: the keeper's own work (the pair came up). */
  now(p: Pair): void;
  /** Settles once the map being written for `hash` is in its review (or failed, or MAP_WAIT_MS passed); none — at once. */
  written(hash: string): Promise<void>;
}

export function mapWrites(maps: Pick<BranchMaps, "get"> | null): MapWrites {
  const going = new Map<string, Promise<void>>();
  return {
    now(p) {
      if (!maps) return;
      const w = maps.get(p).then(
        () => {},
        () => {},
      );
      going.set(p.hash, w);
      void w.then(() => {
        if (going.get(p.hash) === w) going.delete(p.hash);
      });
    },
    async written(hash) {
      const w = going.get(hash);
      if (!w) return;
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([w, new Promise<void>((r) => (timer = setTimeout(r, MAP_WAIT_MS)))]);
      clearTimeout(timer);
    },
  };
}
