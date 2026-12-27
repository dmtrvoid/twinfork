// The words of the panel's two notes what the page asks of an API past the proxy, and what on it Twinfork
// does not compare. Pure functions of the session's numbers — the components only lay them out.

import { neitherAnswers, type Unavailable } from "../../../../compare/answering.js";
import type { Waiting } from "../../../../compare/catchup.js";
import { type Entry, UNREPEATED_WORD, type UnrepeatedEntry } from "../../../../compare/list.js";
import type { Uncompared } from "../../../../compare/protocol.js";
import { readableAddress } from "../../../../text/address.js";
import { heldWords } from "../../../../text/catchup-words.js";
import { requestCount } from "../../../../text/data-words.js";
import { plural } from "../../../../text/labels.js";
import { STATE_LINE_TAIL, TASK_ELSEWHERE } from "../../../../text/review-words.js";
import type { SheetsHeld } from "../../../../text/sheets-fence.js";
import {
  notAnsweringVerb,
  PAUSED_ACCEPT,
  pausedLine,
  RESTARTING,
  STOPPED_TITLE,
  silentVerb,
  who,
} from "../../../../text/unavailable-words.js";
import { blindNames, notComparedRow, tooLargeWhat } from "../../../../text/uncompared-words.js";
import { SIDES, type Side } from "../../../../types.js";
import { SIDE_NAMES } from "../../pairs/format";

/**
 * A line of state under the page's items — what was seen
 * and that it is not an item. «Not mirrored: drag, right click — not an item, does not hold the merge».
 */
export const stateLine = (e: UnrepeatedEntry): string =>
  `${UNREPEATED_WORD.replace(/^./, (c) => c.toUpperCase())}: ${e.what.join(", ")} — ${STATE_LINE_TAIL}`;

/**
 * A page compared in part, beside the decision.
 * «/report compared in part: 8000 of ~10044».
 */
export const partLine = (e: Entry): string =>
  `${e.label.replace(e.page, readableAddress(e.page))}: ${e.detail}`;

/** «1 task is on the play app — not shown here»: the tasks of an app the screen is not on (counted, not drawn). */
export const taskElsewhereLine = (n: number, app: string): string => TASK_ELSEWHERE.line(n, app);

/** The button of that line. */
export const switchWord = (app: string): string => TASK_ELSEWHERE.switch(app);

/** The origins the page asked: «localhost:8080», several — comma-separated. */
export const originsWord = (origins: string[]): string =>
  origins.map((o) => o.replace(/^[a-z]+:\/\//, "")).join(", ");

export const elsewhereTitle = (requests: number): string =>
  `API on another port (${requestCount(requests)}) — backend not observed`;

/** The note of the fence around the person's Google Sheets: its title and what it means for what is on screen. */
export function sheetsHeldNote(held: Record<SheetsHeld, number>): { title: string; text: string } {
  const saves = held.table + held.form;
  const title = [
    saves > 0 && `${saves} ${plural(saves, "save", "saves")} to Google Sheets stopped`,
    held.script > 0 &&
      `${held.script} ${plural(held.script, "Apps Script call", "Apps Script calls")} stopped`,
  ].filter(Boolean);
  return {
    title: title.join(" · "),
    text: [
      "What was stopped never reached your real table, from either version. The page may still say it saved.",
      held.script > 0 &&
        "An Apps Script can write even when it is asked to read, so no call goes out: data that comes from it is missing here.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export const ELSEWHERE_HOW =
  "Proxy /api through the frontend dev server (as in the demo): in its settings, a proxy of /api to the API port (Vite — server.proxy, Next — rewrites); in the frontend, the relative address /api. Then requests go through the Twinfork proxy and everything is seen.";

/** One kind of what is not compared: why it is not compared. */
interface Blind {
  key: keyof Uncompared;
  /** The name in the opened row, with what is special about it. */
  full: (n: number) => string;
  why: string;
}

const BLIND: Blind[] = [
  {
    key: "closed",
    full: (n) => `${plural(n, "web component", "web components")} with closed shadow DOM`,
    why: "only the element itself is visible, its content is not compared",
  },
  {
    key: "frames",
    full: () => "iframe",
    why: "a separate document — Twinfork does not capture it",
  },
  {
    key: "canvases",
    full: () => "canvas",
    why: "a picture, not elements — only its size is compared",
  },
  {
    key: "svgText",
    full: () => "svg with text",
    why: "text inside svg is not compared",
  },
];

export interface BlindRow {
  key: keyof Uncompared;
  n: number;
  /** «web components with closed shadow DOM». */
  what: string;
  why: string;
}

/** The kinds present on the page (count above zero), in the screen's order. */
export function uncomparedRows(u: Uncompared | undefined): BlindRow[] {
  if (!u) return [];
  return BLIND.filter((b) => u[b.key] > 0).map((b) => ({
    key: b.key,
    n: u[b.key],
    what: b.full(u[b.key]),
    why: b.why,
  }));
}

/** «Not compared: 2 web components, 1 iframe» — the folded row; null when there is nothing. */
export function uncomparedLine(u: Uncompared | undefined): string | null {
  if (!u) return null;
  const parts = blindNames(u);
  return parts.length ? notComparedRow(parts.join(", ")) : null;
}

/** «Not compared: DB queries and writes of 2 actions — not measured»; null — none. */
export const unmeasuredNote = (actions: number): string | null =>
  actions > 0
    ? notComparedRow(
        `DB queries and writes of ${actions} ${plural(actions, "action", "actions")} — not measured`,
      )
    : null;

/** «Not compared: GET /api/report response — too large»; null — none. */
export const tooLargeNote = (requests: readonly string[]): string | null =>
  requests.length ? notComparedRow(tooLargeWhat(requests)) : null;

/** The row over the items while a version has not caught up; null — not held. */
export const heldNote = (waiting: Waiting | null): string | null =>
  waiting && heldWords(waiting.why, waiting.side && SIDE_NAMES[waiting.side]);

/**
 * The line under «Comparison paused» over the items — who does not answer (the
 * pair restarting or stopped as a whole; versions silent; or not answering) and that the list
 * holds; null — both answer.
 */
export function pausedNote(u: Record<Side, Unavailable | null>): string | null {
  const subject = pausedSubject(u);
  if (!subject) return null;
  // While neither answers nothing is accepted — the row says it.
  return neitherAnswers(u) ? `${pausedLine(subject)} ${PAUSED_ACCEPT}` : pausedLine(subject);
}

/** Who does not answer, in words ("base and branch silent", "versions restarting"); null — both answer. */
export function pausedSubject(u: Record<Side, Unavailable | null>): string | null {
  const sides = SIDES.filter((s) => u[s] !== null);
  if (!sides.length) return null;
  const whole =
    u.base?.why === "starting"
      ? RESTARTING
      : u.base?.why === "stopped"
        ? STOPPED_TITLE.toLowerCase()
        : null;
  const silent = sides.every((s) => u[s]?.why === "silent");
  const verb = silent ? silentVerb(sides.length) : notAnsweringVerb(sides.length);
  return whole ?? `${who(sides.map((s) => SIDE_NAMES[s]))} ${verb}`;
}
