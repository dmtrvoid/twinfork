// The branch changes a page the test user is not shown. Logged in, the app gives a public
// page (sign-up, the login page itself) a placeholder or takes the visitor elsewhere — the list is
// empty there, and that is not «no changes»: the page is to be seen logged out. Pure: the compare
// screen asks it with what it saw; the banner offers to switch the login mode.
import { pathname } from "../text/address.js";
import { showsApp, visitOf, webAppOf } from "./link.js";
import { matches } from "./templates.js";
import type { BranchMap, MapFile } from "./types.js";

/** What the compare screen saw in the current login mode. */
export interface LoginSight {
  /** Both versions are signed in as the test user. */
  signedIn: boolean;
  /** Where the screen is: the top version's address. */
  path: string;
  /** The address the app took the screen away from with no step of the person's (`SessionState.left`). */
  left: { from: string; to: string } | null;
  /** The web app on screen (its config service); null — not known: any app's pages and files. */
  app: string | null;
}

export interface LoginHint {
  /** The page the branch changes, without its query. */
  page: string;
  /** `placeholder` — the screen is there and the page's files did not load; `redirect` — the app moved on. */
  why: "placeholder" | "redirect";
  /** `redirect`: where the app took the screen, without its query. */
  to: string | null;
  /** The branch's changed files of that page. */
  files: string[];
}

const bare = (address: string) => pathname(address) || "/";

/**
 * Changed files of `app` (or of no web app) the branch map leads to `page` by their route — a route
 * of their own, not the app shell's «everywhere» — that gave no item, no data root: nothing of them
 * was seen. A file of another app is not on this app's page.
 */
function unseenOn(map: BranchMap, page: string, app: string | null): MapFile[] {
  const web = Object.keys(map.apps ?? {});
  return map.files.filter(
    (f) =>
      f.layer === "web" &&
      showsApp(webAppOf(f.service, web), app) &&
      !f.everywhere &&
      !f.entries.length &&
      !f.roots?.length &&
      f.routes.some((t) => matches(t, page)),
  );
}

/**
 * The hint, or null. Redirect: the app took the screen from a page whose changed files fit no route
 * of where it is now. Placeholder: the screen is on such a page, its document reported what it
 * loaded, and their files are not among it — with them loaded and nothing in the list, it is «no
 * changes» (or behind an action), not this.
 */
export function hiddenByLogin(map: BranchMap | null, sight: LoginSight): LoginHint | null {
  if (!map || !sight.signedIn) return null;
  const { left, path, app } = sight;
  if (left && bare(left.to) === bare(path)) {
    const files = unseenOn(map, left.from, app).filter(
      (f) => !f.routes.some((t) => matches(t, path)),
    );
    if (files.length) {
      return {
        page: bare(left.from),
        why: "redirect",
        to: bare(left.to),
        files: files.map((f) => f.path),
      };
    }
  }
  // A document of this app (or of one not said) reported `path`; another app's report says nothing of it.
  const reported = (map.reported ?? []).map(visitOf);
  if (reported.some((v) => v.page === path && showsApp(v.app, app))) {
    const files = unseenOn(map, path, app).filter((f) => !f.loadedOn.includes(path));
    if (files.length) {
      return { page: bare(path), why: "placeholder", to: null, files: files.map((f) => f.path) };
    }
  }
  return null;
}
