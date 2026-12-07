// Which review is open in the canvas, and how a click on a row of the sidebar opens another — read from the
// route, so the sidebar needs nothing from the screen beside it.
// `/?pair=<hash>` (the start), `/pair/<hash>/compare` and `/pair/<hash>` (the status) name it; a click keeps the
// kind of address the person is on, except from the status, which leaves for the start's.
import { navigate, parseRoute, useLocation } from "../router";

export interface Selection {
  /** The review open in the canvas; null — none. */
  selected: string | null;
  /** Open a review in the canvas, the way the current address does. */
  open(hash: string): void;
}

/** The selection of an address: the pure reading (tested without a browser in selection.test.ts). */
export function selectionOf(pathname: string, search: string): Selection["selected"] {
  const route = parseRoute(pathname);
  if (route.name === "list") return new URLSearchParams(search).get("pair");
  if (route.name === "compare" || route.name === "status") return route.hash;
  return null;
}

/** Where a click on a row takes the person who is at `pathname`. */
export const openPath = (pathname: string, hash: string): string =>
  parseRoute(pathname).name === "compare" ? `/pair/${hash}/compare` : `/?pair=${hash}`;

export function useSelection(): Selection {
  const { pathname, search } = useLocation();
  return {
    selected: selectionOf(pathname, search),
    open: (hash) => navigate(openPath(pathname, hash)),
  };
}
