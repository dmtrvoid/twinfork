// The ways on of a branch told as changes, and where the merge stands: beside the sending in the head, or — once it is the one
// thing left to press — under the list, with the word that everything is accepted. One answer for both places, so the button is
// never in two and never in none. Pure; its table — told-ways.test.ts.
import type { ToldCount } from "./state";

/** What stands under the list once every change is accepted: how many, and of them those nobody saw. */
export interface ListEnd {
  accepted: number;
  unseen: number;
}

export interface ToldWays {
  /** The sending is the main button. */
  sendMain: boolean;
  /** null — the merge is the head's. */
  end: ListEnd | null;
}

export function toldWaysOf(k: {
  count: Pick<ToldCount, "told" | "standing">;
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
  const sendMain = k.sends && !k.sent && (told.open.length === 0 || k.conflict > 0);
  // `unviewed` says that nothing else holds the merge (merge-standing.ts): the block names it, the dialog asks about it.
  const merges = standing === "ready" || standing === "unviewed";
  const accepted = told.accepted.length;
  const end =
    merges && !sendMain && k.can && k.listed && accepted > 0
      ? { accepted, unseen: told.accepted.filter((r) => r.unseen).length }
      : null;
  return { sendMain, end };
}
