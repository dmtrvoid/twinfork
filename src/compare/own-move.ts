// The change is the move itself: the way pressed one thing in both versions, and it led the branch alone to another page. Two addresses
// are otherwise a version left behind, and it is sent after the other (`Apart`); here where base stayed is what the change is seen
// by. Pure.
import { samePage } from "../text/address.js";
import type { Side } from "../types.js";
import type { CodeOf } from "./change-numbers.js";
import type { ScreenSaid } from "./lone.js";
import type { Step } from "./steps.js";

/** The last press of the way taken on a page both versions stood on. */
export interface Press {
  page: string;
  /** The changed file whose component drew what was pressed, in the branch; undefined — none did, or nobody can say. */
  by: string | undefined;
}

/** A step that is a press or typing in the page: what comes of it is the page's own answer. */
const PRESSES = new Set<Step["type"]>(["click", "input", "keys", "key", "drag"]);
export const isPress = (s: Step): boolean => PRESSES.has(s.type);

export interface Move {
  press: Press | null;
  at: Record<Side, string>;
  code: CodeOf | undefined;
  /** What the agent says of the page the way ends on. */
  screen: ScreenSaid | undefined;
  /** The changed file that draws the place the change is looked at by, on the branch's page. */
  placeBy: string | undefined;
}

/**
 * Whether the change is this move. Its page new or its place there drawn by its own code — it is to be seen on that page, and base goes
 * there too. With other changes on the branch the move may be theirs: only what this one's file alone draws was pressed for it.
 */
export function isOwnMove({ press, at, code, screen, placeBy }: Move): boolean {
  if (!press || !code || screen === "new") return false;
  if (!samePage(at.base, press.page) || samePage(at.branch, press.page)) return false;
  const files = (of: CodeOf["own"]) => new Set(of.map((p) => p.file));
  const [own, others] = [files(code.own), files(code.others)];
  if (placeBy !== undefined && own.has(placeBy)) return false;
  return !others.size || (press.by !== undefined && own.has(press.by) && !others.has(press.by));
}
