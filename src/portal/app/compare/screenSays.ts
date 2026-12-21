// What the screen says of the page in front, as it stands now (was loginHint.ts) — one place for the panel and the page banners
// (one screen state read by every reader). Whether the branch's public page
// is hidden from the logged-in test user — the banner says so, and the list must not say «base and branch match» of
// a page it was not shown.
import { hiddenByLogin, type LoginHint } from "../../../branchmap/login-hint.js";
import { type Entry, isChecking, isLive, isOffPage, withoutQuery } from "../../../compare/list.js";
import type { CompareState } from "./model";

type Sight = Pick<
  CompareState,
  "status" | "view" | "login" | "paused" | "branchmap" | "path" | "left" | "app"
>;

export function loginHintOf(state: Sight): LoginHint | null {
  const login = state.view?.login;
  if (state.status !== "ready" || !login || state.paused.length) return null;
  return hiddenByLogin(state.branchmap, {
    // The mode asks for the test user; whether the versions are signed in is their agents' word.
    signedIn: login.on && state.login.base === "ok" && state.login.branch === "ok",
    path: state.path,
    left: state.left,
    app: state.app,
  });
}

/** The versions nobody signed in though the mode asks for the test user: the auto login did not get through. */
export const guestsOf = (s: Pick<CompareState, "login">): ("base" | "branch")[] =>
  (["base", "branch"] as const).filter((side) => s.login[side] === "guest");

/**
 * Whether the list holds a difference no element of the page shows — an answer of the server, a schema, a test, an edit with
 * one of these — and where it was found: on this very page (or on none: a schema is of no page), or elsewhere. «No difference
 * found» is not said over the first; over the second it speaks of this page only. `shown` — the edits this page shows,
 * `others` — the rest, each by what differs of it.
 */
export function foundInList(
  path: string,
  offPage: readonly Entry[],
  shown: ReadonlyArray<{ evidence: readonly unknown[] }> = [],
  others: ReadonlyArray<{ evidence: readonly unknown[] }> = [],
): "here" | "elsewhere" | null {
  const found = offPage.filter((e) => isOffPage(e) && !e.left);
  if (shown.some((r) => r.evidence.length)) return "here";
  if (found.some((e) => !e.page || withoutQuery(e.page) === withoutQuery(path))) return "here";
  return found.length || others.some((r) => r.evidence.length) ? "elsewhere" : null;
}

/** What the list and the banners say of the page in front. */
export interface ListSays {
  /**
   * Why the list does not compare now: a version does not answer (`paused`), or one has not caught up (`held`, the
   * row «Comparing…»); null — it compares. A page state read off snapshots that did not meet is not told.
   */
  stopped: "paused" | "held" | null;
  /** The login hides the branch's page here (its banner says it); null — it does not. */
  hint: LoginHint | null;
  /**
   * The line of a list with no live entry on a page really compared: its requests are being read (data items
   * may still come — said «Checking the page’s requests…»), the login hides the branch's page (`hidden`: «Logged in, this page is not shown», the reason
   * under it) or base and branch match; null — no line.
   */
  line: "reading" | "hidden" | "match" | null;
}

type Seen = Sight & Pick<CompareState, "entries" | "held" | "diff" | "requests" | "compared">;

/**
 * The page in front was compared in both frames: the diff on screen is of both versions' snapshots of this very path
 * (`SessionState.compared`). Not while the frames are on the page before (the address changed by «Open», a click's
 * navigation), not while a version still draws or one snapshot is missing. Only then may the screen say
 * anything is the same here.
 */
const comparedHere = (s: Pick<CompareState, "compared" | "path">): boolean => s.compared === s.path;

/**
 * One reading of the screen for the panel and the banners. Where the login hides the branch's page the empty list
 * says `hidden` (its own words, not «match»). «Match» is said only of a page the versions were really
 * compared on: not while a version has not caught up, not on pause, not where the login hides the branch's page, not
 * before both frames are on this page (`comparedHere`) — and «nothing» only from a positive «compared» (an empty list
 * is not «nothing changed»).
 */
export function listSays(state: Seen): ListSays {
  const stopped = state.paused.length ? "paused" : state.held ? "held" : null;
  const hint = loginHintOf(state);
  const normal = state.diff.state === "normal";
  const empty = normal && !stopped && comparedHere(state) && !state.entries.some(isLive);
  // An item on screen speaks for itself while the requests are read: the data item to come stands in the list
  // («Checking the page’s requests…») — no line over it.
  const line = !empty ? null : state.requests === "reading" ? "reading" : hint ? "hidden" : "match";
  return { stopped, hint, line };
}

/**
 * The page in front is being compared now — what the screen says in its own place: «Capturing pages…», the app still
 * coming, «Comparing…» while a version catches up, the page's requests being read, an entry waiting for its data item.
 */
export const comparingNow = (
  s: Pick<CompareState, "status" | "diff" | "held" | "requests" | "entries">,
): boolean =>
  s.status === "loading" ||
  s.status === "waiting" ||
  (s.status === "ready" &&
    (s.diff.state === "loading" ||
      s.held ||
      s.requests === "reading" ||
      s.entries.some(isChecking)));
