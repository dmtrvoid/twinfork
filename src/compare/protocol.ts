// What crosses the iframe boundary: the agent injected into each version's pages talks to
// the portal only through postMessage (different ports are different origins). Shapes here
// are the contract between src/agent, src/proxy and the portal; nothing in this file may
// touch the DOM or Node, because both sides import it.

import type { FrontFacts, RequestOrigin } from "../data/types.js";
import type { DocumentStart } from "../document.js";
import type { RoundKind } from "../round/slice.js";
import type { TimeSaid } from "../text/moments.js";
import type { Own } from "../text/own.js";
import type { PanelPlace } from "../text/review-words.js";
import type { SheetsHeld } from "../text/sheets-fence.js";
import type { Side } from "../types.js";
import type { Anchor, Point } from "./anchor.js";
import type { Step } from "./steps.js";
import type { TextMark } from "./text-mark.js";
import type { ZoomAsk } from "./zoom-keys.js";

/**
 * The proxy puts it, as JSON, into the `data-twinfork-config` attribute of the agent's own
 * <script src> tag (AGENT_CONFIG_ATTRIBUTE) — an inline script would not run under a page's
 * `script-src 'self'`; a script from the page's own origin does.
 */
/**
 * Where the document begins, as its proxy stamped the page (`DocumentStart`, src/document.ts):
 * `asked` — its page request reached the proxy, `doc` — the page went out (its epoch). Filled per response
 * like `status`; absent — a page no proxy served (a test page).
 */
export interface AgentConfig extends Partial<DocumentStart> {
  side: Side;
  /** Pair hash, to tell messages of two open pairs diverged. */
  pair: string;
  /**
   * The run of the pair: when it was made (`Pair.createdAt`). A new pair of the same branch has the
   * same hash and often the same ports, so the same tab storage — what the agent keeps there (the
   * login hand-over) is of one run. Absent — one run only (a test page).
   */
  run?: number;
  /** Exact origin of the portal page; the agent posts only there. */
  portalOrigin: string;
  /** HTTP status of this document as the proxy saw it (404 → page missing on this side). */
  status: number;
  /** The page is the answer to a form the browser posted, not what its address opens. */
  posted?: true;
  /** Prefix the proxy adds to cookie names; the agent applies it to document.cookie. */
  cookiePrefix: string;
  /**
   * Test user from config.yml; null — no auto login. No password: the page never carries it, the
   * agent asks the proxy for it (AGENT_LOGIN_PATH) when it stands on the login page.
   */
  login: LoginAs | null;
  /**
   * A search port's word on the same test user: only its page that signs in (`SIGN_IN_FRAME`) reads it, every other page
   * there has `login: null` and signs in nowhere.
   */
  signIn?: LoginAs;
  /**
   * The seed both versions of the pair draw their randomness from (config.yml `random: same`, src/agent/random.ts);
   * absent — each version its browser's own.
   */
  random?: string;
  /** How far the page's clock is moved, ms: a scenario set a date (src/agent/clock.ts). Absent — the real one. */
  clock?: number;
  /**
   * What this version listens on and runs in (its ports, its folders): the page's text and the
   * proxy's values mask them (src/text/own.ts), so two versions on ports of their own print the same. Absent — a
   * page no keeper's proxy served (a test page): nothing is masked.
   */
  own?: Own;
}

/** A request the page started during an action (fetch, XHR, form submit). */
export interface Started {
  method: string;
  url: string;
  /** A beacon: no answer the page reads, base's second open leaves it out. */
  beacon?: boolean;
}

/**
 * How sure the ghost cursor is: "exact" — the element itself has a pair; "approx" — only an
 * ancestor has; "absent" — the element exists only in the leading version.
 */
export type CursorLevel = "exact" | "approx" | "absent";

/**
 * Why a step could not be done in a version. `not-drawn` — the page drew nothing or stands under an error: that the element
 * is not there says nothing of the element.
 */
export type PerformFailure = "not-found" | "not-drawn" | "timeout" | "rejected" | "secret";

/**
 * Where a repeated step spent its time in the version repeating it. All are
 * `Date.now()` of that version's agent — the same wall clock the leader's `t0` is read from (the two iframes
 * of one window agree to a millisecond). `arrived` — the `perform` reached the
 * agent; `found` — its target was there (equal to `arrived` for a step with none); `sent` — just before the
 * event is dispatched on the page; `waits` — how many times the search for the target slept (B had to wait).
 */
export interface PerformMarks {
  arrived: number;
  found: number;
  sent: number;
  waits: number;
}

/** Who the agent signs in, and where; `session` — made by the project's own code (src/login-session.ts): there is no form to fill. */
export interface LoginAs {
  path: string;
  user: string;
  session?: true;
}

/** The attribute of the agent's <script> tag that holds its config (JSON; `dataset.twinforkConfig`). */
export const AGENT_CONFIG_ATTRIBUTE = "data-twinfork-config";
/** Path the proxy serves the agent script at, on the app's own origin. */
export const AGENT_SCRIPT_PATH = "/__twinfork/agent.js";
/** The path of the page's moved clock as a script of its own, for a page whose code runs before the agent. */
export const CLOCK_PATH = "/__twinfork/clock.js";
/** Path the proxy serves the test user's password at, to the page itself only (`{password}`). */
export const AGENT_LOGIN_PATH = "/__twinfork/login";
/** A page of the version's proxy that puts the user's session (`LoginAs.session`) into the browser and goes on to `to`, a page of the app. */
export const SESSION_PATH = "/__twinfork/session";
export const withSession = (to: string): string => `${SESSION_PATH}?${new URLSearchParams({ to })}`;
/**
 * Where the agent told its proxy a scenario's answer step. The proxy refuses it — the
 * page could say it as well as the agent; the scenario player sets the pair's rules through the keeper instead.
 */
export const AGENT_ANSWERS_PATH = "/__twinfork/answers";
/**
 * Where the agent asks its proxy the original place of a Server Component's frame (`?file=&line=&column=`, src/proxy/server-source.ts):
 * the frame names the server's own chunk, which only the proxy can read. `{file, line, column}`, or `null`.
 */
export const AGENT_SOURCE_PATH = "/__twinfork/source";
/** Where the agent asks its proxy whether the version's server gives a file now (`?url=`) the proxy answered 502 for: 204 — it does. */
export const AGENT_SERVED_PATH = "/__twinfork/served";
/**
 * Where the agent asks its proxy whether the app's code is still on its way to the browser: 202 — a script is, or the last one
 * went out a moment ago and what it imports is about to be asked for; 204 — none. A module the app imports passes no wrapper in
 * the page (src/agent/network.ts), and all of them pass the proxy.
 */
export const AGENT_CODE_PATH = "/__twinfork/code";
/** The name in `Server-Timing` by which a page knows the proxy's own 502 for its script or style (src/agent/unserved.ts). */
export const UNSERVED = "twinfork-unserved";
/** The file of a Server Component's frame: React names the server's chunk under its own scheme (`about://React/Server/file:///…`). */
export const SERVER_FRAME = /^(?:about|rsc):\/\/React\/[^/]+\//;

/**
 * Base's page opened once more, in a frame nobody sees (`src/compare/second-look.ts`). The frame's name tells
 * the agent what it is in, across the frame's documents; the address's mark tells the proxy that a page is for it, and the
 * header — that a request is: neither reaches the app. What such a frame asks is no request of the version's page.
 */
export const LOOK_FRAME = "twinfork-second-look";
export const LOOK_HEADER = "x-twinfork-look";

/**
 * The branch opened once more out of sight on its probe port (ProxyRegistry.probeView), where a data
 * file the branch changed is answered with its values moved (src/compare/data-look.ts). The frame's name tells the agent what
 * it is in; the probe port's own origin keeps its requests apart from the page on screen, so no mark is needed.
 */
export const DATA_FRAME = "twinfork-data-look";
/**
 * A record of a place opened out of sight in both versions (src/places/): the agent says what it shows and the components that
 * draw it, and does nothing. On search ports of its own (ProxyRegistry.searchView), so its requests, its storage and its
 * address are apart from the page on screen.
 */
export const PLACE_FRAME = "twinfork-place-look";
/** The name of the unseen frame a page is pressed in, to find what its buttons lead to (src/places/press.ts). */
export const PRESS_FRAME = "twinfork-press-look";
/**
 * The empty page beside those two that holds a copy of the storage the version has on screen, in memory (src/agent/vault.ts).
 * Its address is answered by the search port itself; the app is not asked.
 */
export const VAULT_FRAME = "twinfork-vault";
export const VAULT_PATH = "/__twinfork/vault";
/**
 * A page of the version's proxy that empties the browser of all the version keeps there — storage, cookies, those no script sees too —
 * and goes on to `to`, a page of the app: it opens as on a first visit.
 */
export const FIRST_VISIT_PATH = "/__twinfork/first-visit";
export const firstVisit = (to: string): string =>
  `${FIRST_VISIT_PATH}?${new URLSearchParams({ to })}`;
/**
 * The unseen page of a search port that signs in with the test user, before the changes' ways are walked there and no version is on
 * screen to be signed in as (src/places/page/way-check.ts). The one unseen page that writes: the sign-in is what it is for.
 */
export const SIGN_IN_FRAME = "twinfork-sign-in";
/** In the window the person signs in in: the page the app kept closed, tried out of sight (src/agent/hand-sign-in.ts). */
export const SIGNED_LOOK_FRAME = "twinfork-signed-look";
/** The person signs in in a window of its own: `at` — the page the app keeps closed until then, `next` — where that window goes after; null — it closes. */
export interface HandSignIn {
  at: string;
  next: string | null;
}
/**
 * The unseen page a change's way is walked in (src/places/page/way-check.ts): the agent of the page on screen, kept from
 * everything that would outlast the page (src/agent/walk-apart.ts).
 */
export const WALK_FRAME = "twinfork-walk";

/**
 * What a page walked out of sight was kept from: a word to the server, a question to the person, another site. `kept` — it wrote
 * to its copy of the browser's storage: its next document does not have it; `unsent` — it set a cookie, then asked the server,
 * who was not sent it; `empty` — it keeps a database the browser has, and this page has none of it.
 */
export type Withheld = "writes" | "asks" | "leaves" | "kept" | "unsent" | "empty" | "acts" | "back";

/** What a page pressed out of sight came to after its steps. */
export interface Pressed {
  /** The look it answers. */
  n: number;
  snapshot: Snapshot;
  /** Of this snapshot, with where its elements are written. */
  facts: FrontFacts | null;
  /** The step (from 0) that found no target: what the page shows is before it. */
  failed?: number;
  /**
   * The last step was kept from what it does: it would have sent something to the server, it asked the person, it would have
   * opened another document.
   */
  stopped?: "writes" | "asks" | "leaves";
  /** Pieces of the branch's changed code that ran at the last step and not before it (`MarkedLines.id`, src/proxy/marks.ts). */
  ran?: string[];
  /** Nodes of the snapshot a person sees that React has a click handler on; absent — none, or a page without React. */
  clicked?: number[];
}

/** The window's function the marks in a module call (src/proxy/marks.ts). */
export const MARK = "__twinforkRan";
const LOOK_MARK = "__twinfork_look=1";

/** `address` (path and query, or a whole URL) with the mark, as the last word of its query. */
export function markLook(address: string): string {
  const hash = address.indexOf("#");
  const [head, tail] = hash < 0 ? [address, ""] : [address.slice(0, hash), address.slice(hash)];
  return `${head}${head.includes("?") ? "&" : "?"}${LOOK_MARK}${tail}`;
}

/** `address` without the mark, byte for byte what it was before `markLook`; null — it has none. */
export function unmarkLook(address: string): string | null {
  const at = address.search(/[?&]__twinfork_look=1(?=&|#|$)/);
  if (at < 0) return null;
  const rest = address.slice(at + 1 + LOOK_MARK.length);
  return (
    address.slice(0, at) +
    (address[at] === "?" && rest.startsWith("&") ? `?${rest.slice(1)}` : rest)
  );
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One element of the page. Indexes are valid only within the snapshot that holds them. */
/** What words said at their marks, by whose words: «text», «attr:<name>», «state:<name>». */
export type Times = Record<string, TimeSaid>;

export interface SnapNode {
  i: number;
  /** Index of the parent node, -1 for the root. */
  parent: number;
  tag: string;
  testid?: string;
  /** Only ids that look stable: generated ones (`:r1:`, uuids, long hex) are dropped. */
  id?: string;
  name?: string;
  /** Explicit role or the implicit one of the tag (button, link, heading …). */
  role?: string;
  /** Accessible-ish name: aria-label, label[for], placeholder, alt, title, own text. */
  label?: string;
  /**
   * The accessible name of an element with a role that is no control and no picture (a dialog, a region, a list): what `label` does
   * not hold and `text` does not say; or an element's words as the code writes them, where the stylesheet draws them in another
   * case («Comments» drawn «COMMENTS»). Only an anchor written by hand is looked for by it (`AnchorIndex.resolve`); the
   * comparison does not read it.
   */
  called?: string;
  /** Normalized text: own text for leaves, whole text for atomic elements (button, a, h1…). */
  text: string;
  /** Key attributes only: href, src, type, placeholder, aria-label, alt, title, disabled… */
  attrs: Record<string, string>;
  /** Classes without generated ones (CSS-modules hashes, emotion, styled-components). */
  classes: string[];
  visible: boolean;
  /** Document coordinates at capture time. */
  rect: Rect;
  /**
   * Where the element stands in its parent's box, px, the parent's own scroll taken out: what a scroll of the page or
   * of a panel does not move. Absent where that does not hold or means nothing: the root, an element with no box, one
   * pinned by `position: fixed` or `sticky` (its document coordinates ride the scroll) — and a snapshot saved before.
   */
  place?: Pick<Rect, "x" | "y">;
  /**
   * An animation or a transition was moving, sizing or fading it, or what it is in, as the snapshot was taken, and ends by
   * itself soon (`MOTION_MAX_MS`): its place, size and visibility are of the way, compared with nothing. Another snapshot goes
   * when it has ended.
   */
  moving?: true;
  /** Worth a list item on its own; wrappers only give structure. */
  meaningful: boolean;
  /** Page area the element lives in: "Header", "Form", heading of its section… (src/text/areas.ts) */
  area: string;
  /** Template signature (tag + stable classes) — repeated elements share it. */
  sig: string;
  /**
   * What the element is in now, beyond its attributes: a field's value (never a secret's), checked,
   * the selected options, `open`, aria-expanded / checked / selected / current / disabled / pressed.
   * Absent when it has none.
   */
  state?: Record<string, string>;
  /** Text past the first 200 characters, as a hash: a change there is a change of the text. */
  tail?: string;
  /**
   * The first `TAIL_KEEP` characters of that text, as they are (the comparison shows a change there as a piece around
   * it): all of it when it is shorter. Absent where the page's budget for them ran out and in a snapshot saved before;
   * a change in what is not kept is known by `tail` only.
   */
  tailText?: string;
  /** The times of day its words hold marks for (src/text/moments.ts), which the comparison reads. */
  times?: Times;
  /** Inside an open shadow root (a web component): walked like the page. */
  shadow?: true;
  /** A truncated page: some of its children are not in the snapshot (unknown, not removed). */
  partial?: true;
  /**
   * An svg with words: all it draws, as a hash (src/agent/svg-print.ts). The same in both versions — the svg is compared;
   * another one, or none (it draws what its markup does not say, or a snapshot saved before) — it is not (`svgText`).
   */
  drawing?: string;
  /** `aria-modal="true"`: a dialog whatever its role says — one self-contained thing (a card). */
  modal?: true;
  /**
   * Of a live region nobody sees — clipped to a point, it is there to be read out (`aria-live`, `role="status"`): the last thing
   * said, compared by what each version has said (src/compare/announced.ts). Its size, place and look mean nothing: no `place`.
   */
  announces?: true;
  /**
   * Hidden (`visible` false): the index of the element that opens the hidden thing it is in — a closed tab's tab, a popover's
   * or a dialog's button, a `<details>`'s summary (src/agent/opener.ts). Absent — visible, or nothing known opens it.
   */
  opener?: number;
}

/**
 * What the page has that the snapshot does not compare: counted, so the screen can say so. Only
 * in a snapshot that has any of it.
 */
export interface Uncompared {
  /** Web components with a closed shadow root: only the host element is compared. */
  closed: number;
  /** Frames: a document of their own. */
  frames: number;
  /** Canvases: pixels, not elements. */
  canvases: number;
  /** SVG with text inside: the svg is one element, its text is not compared — but for one that is the same in both (`drawing`). */
  svgText: number;
}

/** A snapshot cut at the node limit: `nodes` taken of about `of` elements on the page. */
export interface Truncated {
  nodes: number;
  of: number;
}

/**
 * What a version's auto login came to. `failed` — it stands on the form it could not get through; `guest` — the same version on
 * a page open to guests: the page is compared, and who sees it is said. `none` — nothing to say: no login, not begun yet, or
 * the page took the agent off its sign-in page by itself.
 */
export type LoginState = "none" | "trying" | "ok" | "failed" | "guest";

/** The dev server whose error overlay covers a page (`Broken`). */
export type OverlayBy = "vite" | "webpack" | "next";

/**
 * A page the version did not draw: blank (nothing visible — no text, no media, no control), or covered by its dev
 * server's error overlay (a build or runtime error: Vite's, webpack's or rspack's, Next's). Nothing on it is comparable:
 * an answer of `/` with 200 says the server is up, not that the page drew. `message` — the overlay's first words, or
 * the page's last uncaught error on a blank page; absent when there is none. `unserved` — a script or a style of the blank
 * page Twinfork's own proxy could not get from the version's server: the review's hitch, not the project's.
 */
export type Broken =
  | { how: "blank"; message?: string; unserved?: string }
  | { how: "overlay"; by: OverlayBy; message?: string }
  /** The app's own printed line of its uncaught error (em's red «Uncaught Error: …» bar): the page's last error is on it in words. */
  | { how: "error"; message: string }
  /**
   * A sign-in form where the app should be: a visible password field and next to nothing else, with no test user
   * signed in. On both sides it is the page under review, not a block (`diffSnapshots`).
   */
  | { how: "signin" };

export interface Snapshot {
  side: Side;
  /** Grows with every capture of this document; marks and focus refer to one seq. */
  seq: number;
  href: string;
  /** Path + search, what the other version navigates to. */
  path: string;
  status: number;
  title: string;
  /** The page says "not found" (SPA without a 404 status). */
  notFound: boolean;
  login: LoginState;
  nodes: SnapNode[];
  /**
   * The window the page was laid out in (CSS px). The portal resizes both frames at once (a bar over them, the panel),
   * and a layout by the window's height moves with it: snapshots of two sizes are not compared. Absent in old snapshots.
   */
  viewport?: { w: number; h: number };
  /** The page's own styles lay it out for a tablet's or a desktop's width (`src/agent/wide.ts`): not a phone's app. */
  wide?: true;
  /**
   * The page has more elements than a snapshot takes: the visible ones and open dialogs first,
   * then `main`, then the rest — what is cut is not compared. Absent on a page taken whole.
   */
  truncated?: Truncated;
  /** Open shadow roots walked into (their elements are marked `shadow`). */
  shadowRoots?: number;
  /** What is on the page but not compared; absent when there is none. */
  uncompared?: Uncompared;
  /** The page is not drawn — blank or under an error overlay; absent on a drawn page. */
  broken?: Broken;
  /**
   * Taken while the person's typing or action here is not reported yet — the page is
   * ahead of the steps the portal knows, and the list waits for the next snapshot.
   */
  ahead?: true;
  /**
   * Taken before this document was first quiet — its DOM and its network both — the
   * version may still be drawing the page; the list waits for its next snapshot.
   */
  loading?: true;
  /**
   * Taken while a data request of this document (fetch, XHR) had no
   * answer yet, or a script the page added had not come (the code of the page it goes to) — the page may be drawn without its data (an API that does not answer), and a page
   * equal in both versions then says nothing about the items: the list waits for the next snapshot.
   */
  unanswered?: true;
  /**
   * The page is in a state the person's pointer or focus brought here, or their repeat from the other
   * version — a hover, a focus, with no step since (`HoverStates`). It goes with them: a real difference of it is
   * compared, but it is no state a route reaches, and the other version may not be there (yet).
   */
  hovered?: true;
}

/** A node's template signature (`SnapNode.sig`): its tag and its first three classes — repeated elements share it. */
export const sigOf = (tag: string, classes: readonly string[]): string =>
  [tag, ...classes.slice(0, 3)].join(".");

export type ItemKind = "changed" | "added" | "removed" | "moved" | "reworked" | GeometryKind;

/**
 * An ordinary element that changed its size or its place by itself (`geometry.ts`). Not «moved»: that is an
 * element that went elsewhere in the page's structure, with a seam where it stood; here the markup stands as it was.
 */
export type GeometryKind = "resized" | "shifted";

export const isGeometryKind = (kind: string): kind is GeometryKind =>
  kind === "resized" || kind === "shifted";

/** The kind of an element only `side` has: added on branch, removed on base. */
export const onlyKind = (side: Side): "added" | "removed" =>
  side === "branch" ? "added" : "removed";

/** The version an element of this kind exists only in; null — it is in both. */
export const onlySide = (kind: ItemKind): Side | null =>
  kind === "added" ? "branch" : kind === "removed" ? "base" : null;

/** How the agent draws one element. */
/**
 * `fill` — an element inside a reworked one that only this version has, filled with its kind's colour
 * (no words over it); `bare` — no frame: the element has only its number, a part of it is framed; `ghost` — where the element stood in the other version (`Mark.ghost`), a dashed frame.
 */
export type MarkStyle = "glow" | "tint" | "outline" | "dot" | "fill" | "bare" | "ghost";

export interface Mark {
  i: number;
  kind: ItemKind;
  style: MarkStyle;
  /**
   * The mark belongs to the subject of the check — the group pointed at or
   * the selected item — and stands out with a strong frame; `lit` — the one the person is on (the selected item, the
   * member whose chip is under the pointer): a white ring as well; `faint` — not of the group pointed at, stepped back.
   */
  strong?: true;
  lit?: true;
  faint?: true;
  /** The item's number in the portal's list, drawn beside its element (repeats go without). */
  n?: number;
  /** Of an element that repeats a numbered one: that one's number; it is not drawn. */
  of?: number;
  /** What the change is called: said at its frame under the pointer, with all of the page's changes framed. */
  name?: string;
  /**
   * What the round brought to the item, said at its number; its frame takes the
   * kind's colour (amber changed, blue code, green new), dashed once accepted. Absent — another tab.
   */
  round?: RoundKind;
  /**
   * `ghost`: where the element stood in the other version — its box relative to the box of `at` (a
   * node of this version that both versions have) — and what moved («→ 30 px · ↔ 46 → 40 px»). Drawn from `at`'s live box.
   */
  ghost?: {
    at: number;
    box: { x: number; y: number; w: number; h: number };
    label: string;
    /** Only where it would stand: nothing here moved from it, no arrow. */
    still?: true;
  };
  /**
   * The person's verdict on the item: the number turns dark when accepted, a remark gets ✎;
   * `changed` — accepted, but seen in a later round as something else (the callout says so).
   */
  verdict?: "accepted" | "remark" | "changed";
  /** The remark is a question. */
  question?: boolean;
  /** Where the agent stands with the remark; the callout says it. */
  agent?: "waiting" | "taken" | "done" | "answered";
  /**
   * The element shows a value of a data root — «root» its headline (a solid outline of
   * the data colour with the number), «echo» a value that followed from it (a dashed outline with
   * «↳N»). «noise» — a value base says differently on another open, under
   * the person's pointer on the block that shows it (a grey dashed outline).
   */
  data?: "root" | "echo" | "noise";
  /** An echo (Effect): the number of its root (Root cause) — the «N» of its «↳N». */
  effectOf?: number;
  /**
   * An Effect the person objected to — a remark's contour instead of the thin one, and
   * a callout «objection · waiting for agent» with its numbers and the root it should not have followed.
   */
  objection?: {
    label: string;
    value?: { base: string; branch: string };
    root: string;
    agent: "waiting" | "taken" | "done" | "answered";
  };
}

/**
 * The card of a selected task at its element — the task's number («✎ T3»), the
 * tool it was set in, where the agent stands, the task's words and what changed at the element.
 */
export interface TaskCard {
  n: number;
  /** The tool's name («Drawbridge»). */
  tool: string;
  agent?: "waiting" | "taken" | "done" | "answered";
  text: string;
  /** The changes at the element, one line each; empty — none to list (`none` says why, if anything does). */
  found: Array<{ label: string; before?: string; after?: string }>;
  /**
   * What the card says with no change to list — no change in the markup at the element, or the
   * page not compared element by element. Absent — nothing (the task is not linked yet).
   */
  none?: "nothing" | "rewritten";
}

/** What a focused element is drawn with — one kind or the other, never a mix of both. */
export type FocusDecor =
  | {
      kind: "entry";
      spotlight: boolean;
      /** Dimmed round it, but no ring of its own: the part of it that is chosen has its own frame. */
      bare?: true;
      /** The selected item has nothing in this version: the page is dimmed whole — the other one is where to look. */
      dim?: true;
      /** Text of the callout under the element, e.g. "Add task → Create task". */
      callout: string | null;
      /** The callout is the lines of a reworked element, one a row: what changed, shown however few — not the element's name. */
      lines?: true;
      /**
       * The callout of an item one decides: it says where to decide, «Decide in the panel →» — no buttons on the page (the page never moves
       * the focus to a decision button). The overlay's
       * `EntryDecor.decide`, under the same name.
       */
      decide: boolean;
      /**
       * The callout's head: the item's kind, its own number in the screen's list (`n`, of `of` — the same list, so
       * `n` <= `of`; none for an item that is not in it) and how many more elements repeat it. The element drawn may be
       * another item's (a removed one stands at its neighbour), so the number is not read from its mark. The state
       * is read from the mark, so it follows the review.
       */
      card?: { kind: ItemKind; n?: number; of: number; more: number };
    }
  /** The element is a selected task's — a dashed frame, its pin and its card instead of the callout. */
  | { kind: "task"; task: TaskCard };

/** A line between two elements: where a moved element used to stand. */
export interface Seam {
  /** Draw below this node … */
  after?: number;
  /** … or above this one. */
  before?: number;
  kind: ItemKind;
  label: string;
  /** The branch's node it is about: a line of what is not framed is not drawn either. */
  of?: number;
  /** Where an element only the other version has would stand: a dashed line with the change's number. */
  gap?: { n: number };
}

/** Scroll position expressed by an element both versions share, not by pixels. */
export interface ScrollAnchor {
  /** Node of the sender's snapshot at the top of the viewport, or null. */
  i: number | null;
  /** Viewport y of that node's top. */
  offset: number;
  /** Fallback: scrollY / (scrollHeight - innerHeight). */
  ratio: number;
}

/** What the page frames while a plain click there is Twinfork's: the change in hand, or every change. */
export type Clicks = "one" | "all";

/**
 * Keys pressed in the site that belong to the portal: the version, the highlight, mirroring, and
 * the item panel's — L expand / collapse, Shift+L move, A accept, C remark, J / K next / previous —
 * and the folds': B the sidebar, T the toolbar, F the focus, Z the lens.
 */
export type HotKey =
  | "toggle-side"
  | "toggle-highlight"
  | "toggle-mirror"
  | "panel"
  | "move-panel"
  | "accept"
  | "remark"
  | "next"
  | "prev"
  | "fold-sidebar"
  | "fold-toolbar"
  | "focus"
  | "lens"
  /** Esc, when nothing of the page's own is there to close. */
  | "close"
  /** J and K together: every change of the page. */
  | "overview";

/** The keys that stand for a decision: the portal moves the focus to the item's button, never decides. */
export type DecisionKey = Extract<HotKey, "accept" | "remark">;

// The keys go by one table (keytable.ts); `panelKey` is its item-panel lookup.
export { panelKey } from "./keytable.js";

/** What the other version needs to repeat a step of the person: the «step» and the «action» of one act both carry it. */
export interface StepToRepeat {
  step: Step;
  /** The target in this version's last snapshot. */
  at: { seq: number; i: number } | null;
  /** Why a replay of this step may fail: a unique-looking value, a target found by path. */
  unstable: string | null;
  /** When the person's event happened (this agent's clock). */
  t0: number;
}

/**
 * The field the browser found invalid as a click sent its form, and the
 * browser's own hint for it («Please fill out this field.») — the form did not go.
 */
export interface Blocked {
  field: Anchor;
  message: string;
}

/** A React component a document drew, as its facts know it (`CompFact`). */
export interface DrawnComponent {
  /**
   * The file it is written in, as served: «/src/components/X.tsx»; "" — not known: it wrote no element there (it gave back what
   * it was given, a string, nothing), its name is all there is. A reader of before drops such one, as a file no proxy served.
   */
  file: string;
  /** Its display name; a build may cut it or give it none of the source's («_c», «Anonymous»). */
  name: string;
  /** The line of the source it begins at; absent — the served file's alone is known. */
  line?: number;
  /** Of one with no file: a library put it there, and it may be the library's own of that name. */
  byLibrary?: true;
}

/**
 * Among the components drawn: every one on the page that has a name is told, by its file or by its name alone — one that is not told
 * was not there.
 */
export const ALL_NAMED: DrawnComponent = { file: "", name: "" };

/** An element a document drew, where its JSX is written. */
export interface DrawnElement {
  /** As `DrawnComponent`'s. */
  file: string;
  line: number;
  /** From 0; absent — the build does not tell it. */
  column?: number;
}

/** How the page in a picture is scrolled against the live one (src/agent/picture-scroll.ts), CSS px. */
export interface PictureLook {
  /** How far the element in the lens stands from its live place; 0 for one held to the window. */
  moved: number;
  /** What was asked past the end of what scrolls (below 0 — past its top). */
  over: number;
  /** What is left to scroll either way, counted from what was asked; null — the person did not scroll the picture. */
  left: { up: number; down: number } | null;
}

/**
 * Whether an element brought into view is seen: `hidden` — it is in the page, and something of the page covers it or a closed box
 * keeps it; `absent` — it is not there.
 */
export type Sight = "seen" | "hidden" | "absent";

/** How a place is drawn (src/agent/drawn.ts): what its text says and what its styles do, as digests; `boxes` — x, y, w, h of each element and line, from its corner. */
export interface Drawn {
  text: string;
  looks: string;
  boxes: number[];
}

export type AgentMessage =
  /**
   * A new document and where it begins, as its config says (AgentConfig's `DocumentStart`); `traversed` — the browser's
   * history loaded it (Back, Forward); `posted` — it answers a form the browser posted; `signsIn` — the version has a
   * sign-in this document is not done with: under way, or not begun yet (`signs-in` says when it is over).
   */
  | ({
      type: "hello";
      status: number;
      href: string;
      traversed?: true;
      posted?: true;
      signsIn?: true;
      /** The page's clock is moved (`AgentConfig.clock`). */
      dated?: true;
    } & Partial<DocumentStart>)
  | { type: "snapshot"; snapshot: Snapshot }
  /**
   * The page as base's second open shows it (`LOOK_FRAME`, the only frame it is heard from); `wrote` — the
   * page tried to write, and was stopped: what it shows now is not what it shows when left alone.
   */
  | { type: "look"; snapshot: Snapshot; wrote?: true }
  /**
   * The branch on its probe port (`DATA_FRAME`), after the steps it was given (`data-steps` of the same `n`);
   * `failed` — a step found no target, what it shows is no state the page on screen is in; `wrote` — as `look`.
   */
  | { type: "data-look"; n: number; snapshot: Snapshot; failed?: string; wrote?: true }
  /** A record opened out of sight (`PLACE_FRAME`), once drawn and whenever it changes; `facts` — of this snapshot; `wrote` — as `look`. */
  | { type: "place-look"; snapshot: Snapshot; facts: FrontFacts | null; wrote?: true }
  /** A page pressed out of sight (`PRESS_FRAME`), once it rests after the steps of a `press` of the same `n`. */
  | ({ type: "pressed" } & Pressed)
  /** A page walked out of sight (`WALK_FRAME`) was kept from this: what it shows from now on may be not what it would show. */
  | { type: "withheld"; what: Withheld }
  /** The vault (`VAULT_FRAME`) holds the copy that came by the port of `storage-in` of the same `n`. */
  | { type: "stored"; n: number }
  /**
   * Same-origin files this document loaded since the last report (paths), with the page then; none
   * — a page reached inside the app that loaded nothing new, said once: it was shown.
   */
  | { type: "modules"; path: string; urls: string[] }
  /**
   * The React components this document drew on the
   * page since the last report there; none — on a page not reported yet: it drew no component of the app.
   * `passing` — drawn in a passing snapshot only (`HoverStates`, a hover). `elements` — the elements of the app's code a
   * person has before them there, those not told yet; absent — none new. `cut` — the page is larger than is read: it drew more.
   */
  | {
      type: "drawn";
      path: string;
      components: DrawnComponent[];
      elements?: DrawnElement[];
      passing?: true;
      cut?: true;
    }
  /** The React components behind snapshot `facts.seq` and the requests made so far. */
  | { type: "facts"; facts: FrontFacts }
  /**
   * A request this document started and the code that made it, as soon
   * as that is known — a request that changes nothing on screen does not wait for the next facts.
   */
  | { type: "origin"; origin: RequestOrigin }
  /**
   * An in-app navigation of the page (history API, popstate, hashchange); `at` — when it happened,
   * the agent's Date.now().
   * `act` — it happened in the window of an action (`action.act`) or of a performed step
   * (`performed.act`), and `at` is when that began: told at once, since the next page's requests
   * start at once, while the action or the step carries it
   * too (`navTo`). Such a «nav» only borders this version's page for the data analysis: nobody follows it.
   * `traversed` — the browser's history brought it here (Back, Forward); as on `hello`, the person's move.
   */
  | { type: "nav"; href: string; path: string; at?: number; act?: number; traversed?: true }
  | { type: "scroll"; seq: number; anchor: ScrollAnchor }
  /**
   * A key the person pressed in the site. The page's code can post anything, so a hotkey never decides: the portal only
   * navigates by it, and A / C point at the item's button in the panel — no focus moved.
   */
  | { type: "hotkey"; key: HotKey }
  /**
   * A click of the person's that is Twinfork's, not the site's (src/agent/pick.ts): on a change — its frame's node `i` of snapshot
   * `seq`, or its number `n` where it has no element here —, else past every frame. `at` — where, in the window; `control` — on
   * something of the site's own one presses.
   */
  | { type: "pick"; seq: number; i: number | null; n?: number; at: Point; control?: true }
  /** With all changes framed: the number of the one a click here would open; null — none. */
  | { type: "aim"; n: number | null }
  /**
   * The person asked the portal's view from inside the site (src/agent/view-keys.ts): ⌘ + / ⌘ − / ⌘ 0 (`zoom`), a pinch or
   * ⌘ + wheel at a point of this page's viewport (`wheel`, `dy` in px), space held and let go while the view can be moved
   * (`pan`). Only the view moves by it: the page's code can post it too.
   */
  | {
      type: "view";
      zoom?: ZoomAsk;
      wheel?: { dy: number; x: number; y: number };
      pan?: "hold" | "free";
    }
  /**
   * What the agent does about the sign-in. `at` — with «ok» and `path`, the page it led to: when that page began (the address
   * changed, else the last answer the form waited for) — what the version asks from then on is the page's, not the sign-in's.
   * `visit` — with «trying»: the page in front, open to guests, is left for the sign-in page. It is no page the person sees.
   * `sent` — with «failed»: the form was sent and went, and the site stands on its sign-in page still — it asks for something more.
   */
  | {
      type: "login";
      state: LoginState;
      at?: number;
      path?: string;
      visit?: true;
      sent?: true;
    }
  /**
   * The auto login is to be waited for (`on`), or no longer: this page is where it leaves the version — signed in and back on
   * the page it left, given up, or none was needed. `LoginState` does not tell it: «none» is both «not begun» and «not needed».
   */
  | { type: "signs-in"; on: boolean }
  /** The person signed in to this version in the window opened for it (`hand-sign-in`). */
  | { type: "hand-signed" }
  /**
   * The browser began to load another document in place of this one: what is on the page now is not where it will stand.
   * `act` — the performed step whose window was open then, from `t0` on: it was done, and this document may be gone before it
   * says so. What stays (a download, a page that asks first) says nothing more; whoever waits for the next hello waits so long.
   */
  | { type: "leaving"; act?: number; t0?: number }
  /**
   * The colour a phone's browser paints its status bar with for this page: its `theme-color`, else the background at
   * its top edge (`src/agent/tint.ts`); `dark` — light text reads on it. Said when it changes.
   */
  | { type: "tint"; color: string; dark: boolean }
  /** A request to the person's real Google Sheets did not go out (src/text/sheets-fence.ts): one message per request. */
  | { type: "sheets-held"; what: SheetsHeld }
  /**
   * Reply to `snap`: the window drawn as a picture (src/agent/snapshot.ts) — a JPEG data address, of the window `w` × `h`
   * the page had; null — it could not be drawn, `why` — the browser's words for it. One that takes long comes late, not as null.
   */
  | {
      type: "snapped";
      seq: number;
      url: string | null;
      why?: string;
      w: number;
      h: number;
      look: PictureLook;
    }
  /** Reply to `focus`: where the element ended up in the viewport. */
  | {
      type: "focused";
      seq: number;
      i: number;
      rect: Rect | null;
      /** Asked by `focus.text`: the changed words' boxes from the element's top left (a caret — width 0); none found — empty. */
      words?: Rect[];
    }
  /**
   * The person did something in this version — told the moment it happened,
   * with what the other version needs to repeat it (the same fields as its `action`, which follows under the same
   * `act` once the step's window closes, with what the step set off). Not told for a target that waits for its
   * place in a snapshot (`action.waited`): that step goes with its `action` only. A portal that does not know it
   * repeats the step on the `action`, as it always did.
   */
  | ({ type: "step"; act: number } & StepToRepeat)
  /**
   * The person did something in this version (trusted events only). Sent ~150 ms after the
   * event, when the requests it started are known; a navigation it caused comes here as
   * `navTo` (and, at once, as a "nav" of this `act`). `at` — the target in this version's last snapshot.
   * Told at the event already as a «step» of this `act`, unless `waited`.
   */
  | (StepToRepeat & {
      type: "action";
      act: number;
      started: Started[];
      navTo: string | null;
      /**
       * `navTo` is where the step posted a form, not a page that was opened: asked for by its address, it is another
       * page or none («Method Not Allowed»). Where the form led the document says itself.
       */
      posted?: true;
      /**
       * `at` was found after the event: the target (one of several alike) was newer than the
       * snapshot, and the recorder waited for the next one. The other version may lag behind it.
       */
      waited?: true;
      /**
       * A click after which nothing
       * happened in its window — no request, no navigation, no change of the page's markup. An inspection,
       * not an action: no «done in X only» comes of it, and the data window goes on.
       */
      inspection?: true;
      /**
       * The page's markup changed in its window, however the window closed: with `navTo` or a
       * request `started`, a sure sign the step did something here — an absent `inspection` is not, when the window
       * was cut short.
       */
      changed?: true;
      /**
       * The page asked the person in a native dialog (alert, confirm, prompt) in the click's window: what came
       * of it is the person's answer, not the branch's (src/agent/asking.ts).
       */
      asked?: true;
      /** The page failed in the click's window — an error thrown or reported (src/agent/failing.ts). */
      failed?: true;
      /** The browser stopped a form here in the click's window (src/agent/blocking.ts). */
      blocked?: Blocked;
    })
  /**
   * The person did something here the engine does not carry over (contenteditable, drag, the
   * app's own context menu): it happened in this version only.
   */
  | { type: "unrepeated"; what: string }
  /** The network went quiet after an action or a performed step: the end of its window. */
  | { type: "settled"; act: number; t1: number }
  /** Reply to "perform". `value` — what the field holds afterwards (masks, autoformat). */
  | {
      type: "performed";
      act: number;
      ok: true;
      value: string | null;
      navTo: string | null;
      t0: number;
      /**
       * A click after which nothing happened here in its window either, as an
       * action's `inspection`. Absent — it did something here (or it is no click): the leader's inspection, if it
       * was one, is an ordinary step of the journal.
       */
      inspection?: true;
      /** A request step answered in plain text (`isPlainText`), whole: no page shows it, and it is compared by its lines. */
      text?: string;
      /** The step set off a request here in its window (as an action's `started`, only whether). */
      started?: true;
      /** The page asked the person in a native dialog in the step's window here (src/agent/asking.ts). */
      asked?: true;
      /** The page failed in the step's window here (src/agent/failing.ts). */
      failed?: true;
      /** The browser stopped a form here in the step's window (src/agent/blocking.ts). */
      blocked?: Blocked;
      /**
       * The clock marks of this repeat (see `PerformMarks`). Absent from an
       * agent that does not take them, and from a step that is no event on the page (an answer rule).
       */
      marks?: PerformMarks;
    }
  | { type: "performed"; act: number; ok: false; reason: PerformFailure; detail: string }
  /**
   * The real cursor moved here (≤ 1 per frame). `i` — the element under it if it has a pair, else its nearest ancestor
   * with one ("approx"), or the root of a block that exists only here ("absent"); decided with the cursor map of
   * snapshot `seq`. Null — no map of that snapshot yet: it comes again with the map.
   */
  | {
      type: "cursor";
      seq: number;
      i: number | null;
      at: Point;
      level: CursorLevel;
      /** A mouse button is down: the ghost shows the click circle, the pair looks :active. */
      down: boolean;
      /** The hand has not moved since a step put the page's pointer elsewhere (a `hover` step): it stays there in both versions. */
      resting?: true;
    }
  | { type: "cursor-out"; resting?: true }
  /**
   * The focus came to an element here, or a field's caret moved. `i` null — on an element the snapshot has no node of
   * (yet): it comes again with the next map.
   */
  | { type: "caret"; seq: number; i: number | null; start: number | null; end: number | null }
  /** The focus left this version's elements. */
  | { type: "caret-out" }
  /**
   * The person typed into a plain field here (`input`, `textarea`): what it holds now, a key at a time — shown in the other
   * version as it is typed (`echo` to it). No step: typing still settles into one `input` step with its final value.
   * `run` — the run of typing in this document, new at its first key: the field is paired once per run; `target` — its
   * anchor here, `seq`/`i` — its node in the published snapshot.
   */
  | { type: "echo"; run: number; target: Anchor; seq: number; i: number; value: string }
  /**
   * The leading version's pointer or focus is being repeated here (`settled` false), or it is and the
   * page had its moment to show what came of it (true): what this version shows now is compared.
   */
  | { type: "repeat"; settled: boolean }
  /**
   * Reply to `point` of the same `n`, and again whenever the element moves: where it stands in the window (what a box of the
   * page clips of it left out), and its own words. `rect` null — no such element here.
   */
  | { type: "pointed"; n: number; rect: Rect | null; name?: string }
  /** Reply to `sight` of the same `n`; said again with `drawn` once a place that is seen stands still. */
  | { type: "sighted"; n: number; sight: Sight; drawn?: Drawn | null }
  /** Reply to `uncover` of the same `n`: where the element stands in the window once the page stopped; null — it is not here. */
  | { type: "uncovered"; n: number; rect: Rect | null }
  /**
   * Where the node `highlight.stand` named stands in the window — said with each `highlight` that names one, and again as it
   * moves; no size — the page draws none of it now.
   */
  | { type: "stands"; seq: number; i: number; rect: Rect }
  /** The person pressed the pointer or a key in this page while it points at something; `key` — which key. */
  | { type: "point-over"; key?: string }
  /** The nodes of snapshot `seq` each task's selector matched (none — matched nothing or invalid). */
  | { type: "located"; seq: number; found: Array<{ id: string; i: number[] }> };

/**
 * Show an element as in a state its classes are for: `classes` — this version's classes of the
 * element for that state (none: it shows nothing new), `words` — the state, as the pointer's tag says it.
 */
export interface StateRequest {
  classes: string[];
  /** A state of the pointer (under it, pressed): the pointer comes to the element first, so the lens shows when it happens. */
  pointer?: true;
  /**
   * The element's classes of the opposite state (`disabled:opacity-50` when it is shown as enabled): what they declare is
   * undone (`revert`) — else a disabled button shown «when enabled» stays half-transparent.
   */
  undo?: string[];
}

export type PortalMessage =
  | { type: "navigate"; path: string }
  | { type: "scrollTo"; seq: number; anchor: ScrollAnchor }
  | {
      type: "highlight";
      seq: number;
      visible: boolean;
      marks: Mark[];
      seams: Seam[];
      /** The node the portal draws a card of its own at: where it stands is said back (`stands`) while it is named. */
      stand?: number;
      /** What the page says over itself — the group pointed at has nothing on this side; absent — nothing. */
      note?: string;
      /**
       * The person turned the highlight off (H): nothing of Twinfork over the page — the focused element's spotlight, card and
       * task frame too, not only the marks. Apart from `visible`, which the auto-hide after
       * a switch and a page not compared also put out: the card stays through those.
       */
      off?: true;
      /**
       * A plain click here is Twinfork's: `one` — the change in hand is framed, `all` — every change of the page is. Absent — clicks
       * are the site's.
       */
      clicks?: Clicks;
    }
  /** A hint of the portal's lies over the page: the frames step back under it. */
  | { type: "soft"; on: boolean }
  /** The other version's pointer is on the change `n`: its frames stand out here as well; null — on none. */
  | { type: "aimed"; n: number | null }
  | {
      type: "focus";
      seq: number;
      i: number;
      /**
       * "center" — the element in the middle of the viewport (the list and the lens); "top" — pinned
       * to the viewport top (no caller now).
       */
      align: "center" | "top";
      /** What is drawn at the element: an entry's spotlight and callout, or a selected task's frame and card. */
      decor: FocusDecor;
      /**
       * The lens stands over the window's lower part: the element is centred in the `room` px of the window above it, not in
       * the whole window. None — the whole.
       */
      room?: number;
      /**
       * The selection moved to the element: the page glides to it (the eye sees where it went), and `focused` is said once it has
       * stopped — never the place it started from. None — at once (the lens: its crop must not slide).
       */
      smooth?: true;
      /** The lens: the changed words to find in the element and measure. */
      text?: TextMark;
      /** A class change only a state shows: show the element as in it (src/agent/state-preview.ts). */
      state?: StateRequest;
      /**
       * The lens, a version without the element: the box it has in the other version, from where the content of node `i`
       * starts (its nearest ancestor both have; its own scroll taken out, as `SnapNode.place`) — that place is centred and answered for, the node itself is not lit.
       */
      place?: Rect;
      /** The selection of a part of the element: that box in it (as `place` is) is brought to the middle, the element is lit. */
      aim?: Rect;
    }
  | { type: "blur" }
  /**
   * The portal draws this page at scale `k` (split view, lens): the overlay draws at 1 / k to keep its size on screen; `panel`
   * — where its item panel is, which the callout points to; `pan` — the view is zoomed past its cell and can be moved (space
   * held in the page is the portal's grab then, src/agent/view-keys.ts); `touch` — on a phone's or a tablet's screen: a
   * finger in place of the mouse (src/agent/touch.ts).
   */
  | { type: "zoom"; k: number; panel?: PanelPlace; pan?: true; touch?: true }
  | { type: "resnapshot" }
  /**
   * The lens is open: draw the window as a picture at `scale` of its CSS pixels; the answer is `snapped` of the same `seq`. `by` —
   * the person's wheel over the picture, at a point of the window: the picture is of the page scrolled so, the live one stays.
   */
  | {
      type: "snap";
      seq: number;
      scale: number;
      by?: { dy: number; x: number; y: number };
    }
  | { type: "login-retry" }
  /** Wait for the person to sign in in a window of its own; null — no longer. */
  | { type: "hand-sign-in"; ask: HandSignIn | null }
  /**
   * Do one step here: a mirrored action, or a step of a route or a scenario. `fresh` on a goto:
   * load the page anew even if it is the current one (a route needs a clean in-memory state). `submit` — a click whose
   * target is paired by structure alone: pressed only as the one submit of its form.
   */
  | {
      type: "perform";
      act: number;
      step: Step;
      timeoutMs: number;
      fresh: boolean;
      submit?: true;
    }
  /** The steps from the page's address to the state the probe looks at (`DATA_FRAME` only), then a snapshot. */
  | { type: "data-steps"; n: number; steps: Step[] }
  /**
   * The steps to take from the page as it opens, then what it shows (`PRESS_FRAME` only); `rest` — once nothing on it has
   * changed for a while: an app that keeps its data in the browser draws it with no request to wait for.
   */
  | { type: "press"; n: number; steps: Step[]; rest?: true }
  /**
   * The version on screen: a copy of its storage goes down the port that comes with this. The portal holds neither end by
   * then, so what is in the copy — the person's sign-in — passes by its code.
   */
  | { type: "storage-out" }
  /** The vault (`VAULT_FRAME` only): the copy comes by the port that comes with this. */
  | { type: "storage-in"; n: number }
  /** View mode: in split view the agent draws the ghost and the caret. */
  | { type: "mode"; split: boolean }
  /**
   * The person's last click here was on an element the branch added (`ExpectedView`): label the place of it — on while that
   * step is the one in force, off when it ends. Said to the branch only; the label is the agent's, drawn over the page.
   */
  | { type: "click-tag"; on: boolean }
  /**
   * The cursor map of this version's snapshot `seq`: elements that have a pair, and roots of
   * blocks that exist only here (added on branch, removed on base).
   */
  | { type: "cursor-map"; seq: number; paired: number[]; only: number[] }
  /**
   * Draw the ghost cursor over this version's node `i` at `at` (split view; in overlay it is only where the hover is);
   * `i` null with "absent" — hide it and show `label` at the edge. The element under it looks hovered (and active if
   * down), and the page hears the pointer come, as it would from a person (`Repeat`).
   */
  | {
      type: "ghost";
      seq: number;
      i: number | null;
      at: Point;
      level: CursorLevel;
      lead: Side;
      down: boolean;
      /** For "absent": what is missing here, and its kind's colour. */
      label: string | null;
      kind: "added" | "removed" | null;
      /** For "absent": the block's nearest ancestor with a pair — the pointer over the block is over it too. */
      hover?: number;
      /** Mirroring is off, the page hears nothing of it. */
      still?: true;
      /** The hand rests: the page's pointer stays where a `hover` step put it. */
      resting?: true;
    }
  /**
   * The ghost goes. `release` — the pointer has really left the pair; without it the portal only cannot name the element
   * now (a snapshot on its way): what the page was told stays until it can. `resting` — as of a ghost.
   */
  | { type: "ghost-off"; release?: true; resting?: true }
  /**
   * Show this version's node `i` as focused and the caret where the leader has it; the page hears the focus come
   * (`Repeat`), unless `still` (mirroring is off). The browser's real focus stays where it is.
   */
  | {
      type: "caret";
      seq: number;
      i: number;
      start: number | null;
      end: number | null;
      still?: true;
    }
  /** The focus has left the pair. */
  | { type: "caret-off" }
  /**
   * The leading version's field as the person types it: put the value in this version's field of that name, so the
   * letters come in as they are typed. Only shown — the typing's step comes when it settles and is what counts.
   */
  | { type: "echo"; target: Anchor; value: string }
  /**
   * Find the element `step` would be done on, by the rule it is done by, bring it into view and say where it stands (`pointed`)
   * until `point-off`; nothing is done on it. `centre` — to the middle of the window, as the selection is. `at` — this version
   * lacks the element: it would stand there in the one found, from where its content starts; that place is brought, nothing is said.
   */
  | { type: "point"; n: number; step: Step; timeoutMs: number; centre: boolean; at?: Rect }
  | { type: "point-off" }
  /**
   * Bring the element of `step` into view, as `point` does, and say whether the person sees it there (`sighted`): only the page
   * knows what lies over it once it is scrolled. `at` — as of `point`.
   */
  | { type: "sight"; n: number; step: Step; timeoutMs: number; at?: Rect }
  /**
   * The portal stands over the window's lower part (the strip of code): the top `room` px of it are left. The element of `step` is
   * brought there, and so is whatever a show points at meanwhile (`point`). `step` null — only the room is said.
   */
  | { type: "uncover"; n: number; step: Step | null; room: number; timeoutMs: number }
  /** Nothing stands over the window any more: the page is back where it was, unless the person has scrolled it since. */
  | { type: "uncover-off" }
  /** Find the elements of tasks by the selectors their tools gave; the answer is `located`. */
  | { type: "locate"; seq: number; queries: Array<{ id: string; css: string }> };

/** Envelope on the wire: a marker and the sender, so stray messages are ignored. */
export type Wire<T> = { twinfork: 1; pair: string; side: Side } & T;

export function isWire(data: unknown): data is Wire<{ type: string }> {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { twinfork?: unknown }).twinfork === 1 &&
    typeof (data as { type?: unknown }).type === "string"
  );
}

/**
 * The proxy's own error page (502 — the version's server did not answer) has no agent; one
 * line of script on it posts this to the portal in the same envelope, so the screen says which
 * version is down at once instead of waiting for a hello that cannot come.
 */
export type DownMessage = { type: "down"; status: number; error: string };
