// Which Root cause speaks for the file its place is in: the branch map credits the file to
// the item (branchmap/link.ts) and the count judges the file through it (counting.ts `rootsOf`) — one rule for both.
// A leaf: it imports types only, as the count does.
import type { CodeRef, DataRoot, Verdict } from "../data/types.js";

/**
 * A verdict that names the place where the branch's edit broke the value: `front`, `backend`, `input`, `file`. `unknown` only
 * guesses one («if the Root cause is in the frontend — …»), `noise` says the value moves on its own: the item shows nothing of
 * that file, which waits by its own place.
 */
const NAMES_ITS_PLACE: Record<Verdict, boolean> = {
  front: true,
  backend: true,
  input: true,
  file: true,
  unknown: false,
  noise: false,
};

/** The file a root's item is judged as showing; null — none (no place, or a verdict that does not name it). */
export const judgedFile = (root: Pick<DataRoot, "verdict" | "code">): string | null =>
  NAMES_ITS_PLACE[root.verdict] ? (root.code?.file ?? null) : null;

/** The places a root's item is judged as showing: its own and its chain's (a server file the chain passes through). */
export const judgedPlaces = (root: Pick<DataRoot, "verdict" | "code" | "chain">): CodeRef[] =>
  NAMES_ITS_PLACE[root.verdict]
    ? [root.code, ...root.chain.map((l) => l.code)].filter((c): c is CodeRef => !!c)
    : [];
