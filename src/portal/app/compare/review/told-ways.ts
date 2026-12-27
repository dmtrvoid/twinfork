// The ways on of a branch told as changes, and where the merge stands: beside the sending in the head, or — once it is the one
// thing left to press — under the list, with the word that everything is accepted. One answer for both places, so the button is
// never in two and never in none. Pure; its table — told-ways.test.ts.
import type { ToldCount } from "./state";

/** What stands under the list once every change is accepted, and what cannot be shown is read. */
export interface ListEnd {
  accepted: number;
  total: number;
  /** The accepted are all there is: nothing was only read, and no two were taken as one. */
  whole: boolean;
}

export interface ToldWays {
  /** The sending is the main button. */
  sendMain: boolean;
  /** null — the merge is the head's. */
  end: ListEnd | null;
}

export function toldWaysOf(k: {
  count: Pick<ToldCount, "told" | "standing" | "accepted" | "total" | "left">;
  /** Something goes back to the agent (`decisionOf`), and has gone already. */
  sends: boolean;
  sent: boolean;
  /** Files in a remembered conflict with main. */
  conflict: number;
  /** The review on screen takes decisions: not an older commit. */
  can: boolean;
  /** The list of the changes is on screen: the telling came and was read. */
  listed: boolean;
  /** The branch is in main already, or was set back to it (`isOver`): the end card has the word, and there is no way on. */
  over: boolean;
}): ToldWays | null {
  if (k.over) return null;
  const { told, standing } = k.count;
  const sendMain = k.sends && !k.sent && (k.count.left === 0 || k.conflict > 0);
  const { accepted, total } = k.count;
  const done = told.accepted.length;
  const read = told.read?.length ?? 0;
  // What is not read holds it in the head: reading is what is left to press.
  const end =
    standing === "ready" && !sendMain && k.can && k.listed && done + read > 0
      ? { accepted, total, whole: done === total && read === 0 }
      : null;
  return { sendMain, end };
}
