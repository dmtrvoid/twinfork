// What a message from a version's frame may make the portal do: one leaf for all of them. The
// frame's document runs the branch's own code, which can post any message in the envelope (the
// pair's hash and the proxy's origin are in its page): so nothing here is a decision, and no type
// of it can carry one. A decision is born only of a trusted event in the
// portal's own document. A new message of the agent gets its line in FRAME_MESSAGES first — ask
// what happens when the branch's code sends it.

import type { Point } from "./anchor.js";
import type {
  AgentMessage,
  DecisionKey,
  DownMessage,
  DrawnComponent,
  DrawnElement,
  HotKey,
  PictureLook,
  Rect,
} from "./protocol.js";
import { isScenarioStep, type Step } from "./steps.js";

export type FrameIntent =
  /** Files a document loaded on a page: data for the keeper, which keeps only what the proxy served. */
  | { kind: "loaded"; path: string; urls: string[] }
  /**
   * The React components a document drew on a page: the same. `passing` —
   * drawn in a passing snapshot only (a hover).
   */
  | {
      kind: "drawn";
      path: string;
      components: DrawnComponent[];
      elements?: DrawnElement[];
      passing?: true;
      cut?: true;
    }
  /** The proxy's own 502 page (no agent there): the version's server did not answer. */
  | { kind: "down"; status: number; error: string }
  /** A panel key pressed in the site: it moves around the screen. */
  | { kind: "navigate"; key: NavKey }
  /**
   * A or C pressed in the site: the panel points at its button — no focus moved, nothing opened (the page never moves
   * the focus to a decision button).
   */
  | { kind: "point"; key: DecisionKey }
  /**
   * The view's zoom asked from the site (⌘ + / − / 0, a pinch at a point of the page, space held): only the view moves —
   * the page's code can say it too, and all it can do is zoom the portal's view.
   */
  | ({ kind: "view" } & Omit<Extract<AgentMessage, { type: "view" }>, "type">)
  /**
   * The window drawn as a picture for the lens (src/agent/snapshot.ts): the stage shows it where the live frame stood. Only an
   * image's data address is taken — the page's code can say it too, and all it can do is show a picture of its own.
   */
  | {
      kind: "snap";
      seq: number;
      url: string | null;
      why?: string;
      w: number;
      h: number;
      look: PictureLook;
    }
  /**
   * A click on a change, or past them all (src/agent/pick.ts). As a key: only from the frame with the focus — a click in
   * a frame gives it — and all it does is choose what is framed; nothing is decided.
   */
  | { kind: "pick"; seq: number; i: number | null; n?: number; at: Point; control?: true }
  /**
   * Where the place of the open change stands in the window: the portal's card is drawn at it. The branch's code can say it too,
   * and all it can do is move the card about inside its own window — a card that moved takes no press for a while (fresh-press.ts).
   */
  | { kind: "stands"; seq: number; i: number; rect: Rect }
  /** The person signed in to this version in a window of its own. */
  | { kind: "hand-signed" }
  /** What the frame saw and did: the session's to compare (src/compare/session.ts, onAgent). */
  | { kind: "session"; msg: AgentMessage };

/** The longest «why» of a picture that did not draw is taken: it goes to the console. */
const WHY_MAX = 200;

type Route =
  | "loaded"
  | "drawn"
  | "down"
  | "hotkey"
  | "pick"
  | "view"
  | "snap"
  | "stands"
  | "hand-signed"
  | "session";

/** Every message a frame sends, and where it goes. `down` is the proxy's error page's own line. */
export const FRAME_MESSAGES: Record<AgentMessage["type"] | DownMessage["type"], Route> = {
  hello: "session",
  snapshot: "session",
  // The branch's code can say it from its frame: the session has no case for it there, only base's unseen frame is heard.
  look: "session",
  // Only the branch's unseen probe frame is heard saying it (the controller routes it by the frame's window).
  "data-look": "session",
  // Only a record's unseen frame says it, to the search that opened it (src/places/frames.ts): no session has a case for it.
  "place-look": "session",
  // Heard from the unseen frame alone (src/places/page/frames.ts).
  pressed: "session",
  // The same: from the frame a way is walked in (src/places/page/way-check.ts).
  withheld: "session",
  stored: "session",
  modules: "loaded",
  drawn: "drawn",
  facts: "session",
  origin: "session",
  nav: "session",
  scroll: "session",
  hotkey: "hotkey",
  pick: "pick",
  // The branch's code can say it: a frame of a change stands out in the other version, nothing more.
  aim: "session",
  stands: "stands",
  // The view's zoom (src/agent/view-keys.ts): the branch's code can zoom the portal's view, nothing more.
  view: "view",
  login: "session",
  // The branch's code can say it: a run it holds back ends by itself, with the words that the sign-in did not finish.
  "signs-in": "session",
  // The branch's code can say it: the banner then stops waiting for the person, and the pages load anew.
  "hand-signed": "hand-signed",
  // The branch's code can say it: a run waits for the next document, STEP_REST_MAX_MS at most.
  leaving: "session",
  tint: "session",
  // The branch's code can say it: a count in a note grows, nothing is let through by it.
  "sheets-held": "session",
  focused: "session",
  snapped: "snap",
  step: "session",
  action: "session",
  unrepeated: "session",
  settled: "session",
  performed: "session",
  cursor: "session",
  "cursor-out": "session",
  caret: "session",
  // The branch's code can say it: the session sends only the value to the other version's field of the person's typing.
  echo: "session",
  // The branch's code can say them: what they move is only whether a hover's snapshot is compared, and it can post any snapshot.
  "caret-out": "session",
  repeat: "session",
  located: "session",
  // The branch's code can say both: a box (its numbers checked, showing.ts) only moves the clear part of a window gone out for
  // two seconds, its words are drawn as text; a press only brings the window back.
  pointed: "session",
  "point-over": "session",
  // The branch's code can say it: the word «shown» on a card is then its own page's lie — as any snapshot it posts can be.
  sighted: "session",
  // As `pointed`: its numbers checked, it only moves the version within its own cell.
  uncovered: "session",
  down: "down",
};

/** Keys forwarded from the site: the session's own toggles, the moves (the panel's, the folds'), A / C. */
const KEYS = {
  "toggle-side": "session",
  "toggle-highlight": "session",
  "toggle-mirror": "session",
  panel: "navigate",
  "move-panel": "navigate",
  next: "navigate",
  prev: "navigate",
  "fold-sidebar": "navigate",
  "fold-toolbar": "navigate",
  focus: "navigate",
  lens: "navigate",
  close: "session",
  overview: "session",
  accept: "point",
  remark: "point",
} as const satisfies Record<HotKey, "session" | "navigate" | "point">;

/** The keys that only move around the screen: the item panel's, the folds' and the lens' — those `KEYS` sends to `navigate`. */
export type NavKey = {
  [K in keyof typeof KEYS]: (typeof KEYS)[K] extends "navigate" ? K : never;
}[keyof typeof KEYS];

/** The components a message or a request names, nothing else of them taken; null — of another shape. */
export function componentsOf(said: unknown): DrawnComponent[] | null {
  if (!Array.isArray(said)) return null;
  const out: DrawnComponent[] = [];
  for (const c of said as unknown[]) {
    const { file, name, line, byLibrary } = (c ?? {}) as Record<string, unknown>;
    if (typeof file !== "string" || typeof name !== "string") return null;
    if (line !== undefined && !Number.isInteger(line)) return null;
    out.push({
      file,
      name,
      ...(line === undefined ? {} : { line: line as number }),
      ...(byLibrary === true ? { byLibrary } : {}),
    });
  }
  return out;
}

/** The same of the elements; none said — none. */
export function elementsOf(said: unknown): DrawnElement[] | null {
  if (said === undefined) return [];
  if (!Array.isArray(said)) return null;
  const out: DrawnElement[] = [];
  for (const e of said as unknown[]) {
    const { file, line, column } = (e ?? {}) as Record<string, unknown>;
    if (typeof file !== "string" || !Number.isInteger(line)) return null;
    if (column !== undefined && !Number.isInteger(column)) return null;
    out.push({
      file,
      line: line as number,
      ...(column === undefined ? {} : { column: column as number }),
    });
  }
  return out;
}

const own = <T extends object>(table: T, key: unknown): key is keyof T =>
  typeof key === "string" && Object.hasOwn(table, key);

/**
 * What a document that has gone may still be heard saying: what it did as it left. Not what it looked like:
 * a snapshot of the page just left would stand over the next document's.
 */
const LAST_WORDS: ReadonlySet<string> = new Set<AgentMessage["type"]>([
  "step",
  "action",
  "performed",
  "nav",
]);

export const isLastWord = (type: string): boolean => LAST_WORDS.has(type);

/** A message's `step` is one only a scenario makes — an answer, rows of data, a request — whatever message carries it: a step, an action, a repeat. */
const isScenarios = (step: unknown): boolean =>
  typeof step === "object" && step !== null && isScenarioStep(step as Step);

/**
 * What the portal itself knows of where the person's keys go: `holdsFocus` — the frame the message comes from holds the
 * portal's focus (`document.activeElement` is its iframe), the one frame a key of the person's can have been pressed in.
 * `layerOpen` — a modal layer of the portal (a dialog, a sheet, a menu) is open: the person's
 * keys belong to it, and a key a frame reports does nothing then, whatever holds the focus.
 */
export interface FrameFocus {
  holdsFocus: boolean;
  layerOpen: boolean;
}

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** How the page in a picture is scrolled, as its agent says it; null — not said as it should be. */
function lookOf(v: unknown): PictureLook | null {
  const { moved, over, left } = (v ?? {}) as { moved?: unknown; over?: unknown; left?: unknown };
  if (!finite(moved) || !finite(over)) return null;
  if (left === null) return { moved, over, left };
  const { up, down } = (left ?? {}) as { up?: unknown; down?: unknown };
  return finite(up) && finite(down) ? { moved, over, left: { up, down } } : null;
}

/**
 * What a frame's message (its envelope already checked) makes the portal do; null — nothing. A
 * key counts only from the frame that holds the portal's focus — in the comment box, on a button of the panel or nowhere,
 * the person's keys go to the portal itself, and «a key was pressed in me» is the page's own word.
 */
export function frameIntent(
  data: { type: string } & Record<string, unknown>,
  focus: FrameFocus,
): FrameIntent | null {
  const { type } = data;
  if (!own(FRAME_MESSAGES, type)) return null;
  const route = FRAME_MESSAGES[type];
  switch (route) {
    case "loaded": {
      const { path, urls } = data;
      if (typeof path !== "string" || !Array.isArray(urls)) return null;
      if (!urls.every((u): u is string => typeof u === "string")) return null;
      return { kind: route, path, urls };
    }
    case "drawn": {
      const { path } = data;
      const components = componentsOf(data.components);
      const elements = elementsOf(data.elements);
      if (typeof path !== "string" || !components || !elements) return null;
      return {
        kind: route,
        path,
        components,
        ...(elements.length ? { elements } : {}),
        ...(data.passing === true ? { passing: true as const } : {}),
        ...(data.cut === true ? { cut: true as const } : {}),
      };
    }
    case "hand-signed":
      return { kind: route };
    case "down":
      return { kind: "down", status: Number(data.status), error: String(data.error) };
    case "hotkey": {
      const { key } = data;
      if (!focus.holdsFocus || focus.layerOpen || !own(KEYS, key)) return null;
      const to = KEYS[key];
      if (to === "navigate") return { kind: "navigate", key: key as NavKey };
      if (to === "point") return { kind: "point", key: key as DecisionKey };
      return { kind: "session", msg: { type: "hotkey", key } };
    }
    case "pick": {
      const { seq, i, n } = data;
      const { x, y } = (data.at ?? {}) as Record<string, unknown>;
      if (!focus.holdsFocus || focus.layerOpen) return null;
      if (!Number.isInteger(seq) || !(i === null || Number.isInteger(i))) return null;
      if (!finite(x) || !finite(y)) return null;
      return {
        kind: "pick",
        seq: seq as number,
        i: i as number | null,
        ...(Number.isInteger(n) ? { n: n as number } : {}),
        at: { x, y },
        ...(data.control === true ? { control: true as const } : {}),
      };
    }
    case "stands": {
      const { seq, i } = data;
      const { x, y, w, h } = (data.rect ?? {}) as Record<string, unknown>;
      if (!Number.isInteger(seq) || !Number.isInteger(i)) return null;
      if (!finite(x) || !finite(y) || !finite(w) || !finite(h)) return null;
      return { kind: route, seq: seq as number, i: i as number, rect: { x, y, w, h } };
    }
    case "view": {
      // Under an open dialog or menu nothing moves; a key (⌘ + / −, space) only from the frame with the focus, a wheel from
      // the frame under the pointer — which need not hold the focus.
      if (focus.layerOpen) return null;
      const { zoom, wheel, pan } = data;
      if (zoom === "in" || zoom === "out" || zoom === "fit")
        return focus.holdsFocus ? { kind: "view", zoom } : null;
      if (pan === "hold" || pan === "free")
        return focus.holdsFocus || pan === "free" ? { kind: "view", pan } : null;
      const w = wheel as { dy?: unknown; x?: unknown; y?: unknown } | undefined;
      if (w && [w.dy, w.x, w.y].every((n) => typeof n === "number" && Number.isFinite(n)))
        return { kind: "view", wheel: { dy: w.dy as number, x: w.x as number, y: w.y as number } };
      return null;
    }
    case "snap": {
      const { seq, url, w, h } = data;
      if (typeof seq !== "number" || typeof w !== "number" || typeof h !== "number") return null;
      if (url !== null && !(typeof url === "string" && url.startsWith("data:image/jpeg;base64,")))
        return null;
      const why = typeof data.why === "string" ? { why: data.why.slice(0, WHY_MAX) } : {};
      const look = lookOf(data.look);
      return look && { kind: "snap", seq, url, ...why, w, h, look };
    }
    default:
      // Such a step is the scenario player's alone. No agent records one; a frame saying it is the branch's code —
      // repeated, it would set base's answers, or ask base's server what the branch wants.
      if (isScenarios(data.step)) return null;
      return { kind: "session", msg: data as unknown as AgentMessage };
  }
}
