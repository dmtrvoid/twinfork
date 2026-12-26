// What the person's open comment on an item is about («Send back to agent» and the panel's Comments
// filter): the words, and — when it was written at a row of the lens (`LENS_WORDS.about`) — the change inside it names,
// with that change's number in the lens and the changes with no comment. One reading for the dialog and the panel.

import { isQuestion } from "../../../../review/notes.js";
import { type Part, partsOf } from "../../../../review/signature.js";
import { owed } from "../../../../review/thread.js";
import type { ReviewItem } from "../../../../review/types.js";
import { splitAbout } from "../../../../text/lens-words.js";

export interface CommentOn {
  /** The person's words, without the «About “…”:» lead of a row's comment. */
  text: string;
  question: boolean;
  /** The change inside the item the comment is about, and its number among the changes (1-based). */
  part?: Part;
  n?: number;
  /** The changes inside with no comment: all of them but `part`; empty when the comment is about the whole item. */
  others: Part[];
}

/** The open comment (or question) on the item; null — none. */
export function commentOn(item: ReviewItem): CommentOn | null {
  const remark = owed(item).remark;
  if (!remark) return null;
  const about = splitAbout(remark.text);
  const parts = partsOf(item.subject);
  const at = about ? parts.findIndex((p) => p.label === about.change) : -1;
  const part = at >= 0 ? parts[at] : undefined;
  return {
    text: about && part ? about.text : remark.text,
    question: isQuestion(remark),
    ...(part ? { part, n: at + 1 } : {}),
    others: part ? parts.filter((p) => p !== part) : [],
  };
}
