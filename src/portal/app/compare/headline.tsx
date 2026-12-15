// How an item is named, wherever it is named — its card in the list, the collapsed bar, the composer's chip, the
// thread, the decision's lists. A leaf beside `ItemTile`, not in panel/: review/* reads it too, and review/ does not reach into the panel. Words and the small pieces they
// are drawn with, no store.

import { VALUES_DIFFER } from "../../../compare/labels.js";
import type { DataEntry, Entry } from "../../../compare/list.js";
import { isChecking, isElement, pageOf } from "../../../compare/list.js";
import { headlineOn } from "../../../data/head.js";
import type { ValuePair } from "../../../data/types.js";
import { describeSubject, GONE } from "../../../review/subject.js";
import { API_WORDS } from "../../../text/backend-words.js";
import { CHECKING_WORDS, HEAD_TITLE } from "../../../text/data-words.js";

/** «~~$3,924.24~~ → $5,222.24». */
export function Change({ pair }: { pair: ValuePair }) {
  return (
    <span>
      <s className="text-muted-foreground">{pair.base}</s>
      {" → "}
      {pair.branch}
    </span>
  );
}

/** «was → now» as words (a `title`), an empty side «∅». */
export const wasNowText = ({ before, after }: { before: string; after: string }): string =>
  `${before || "∅"} → ${after || "∅"}`;

/** «~~was~~ → now» of a change of text, an empty side «∅» — the card's head and the lens's line under its head. */
export function WasNow({ before, after }: { before: string; after: string }) {
  return (
    <>
      <s className="text-muted-foreground">{before || "∅"}</s>
      {" → "}
      {after || "∅"}
    </>
  );
}

const TAIL = ` · ${VALUES_DIFFER}`;

/**
 * A «values differ» item:
 * «Amount changed in 12 rows» and the muted «· values differ».
 */
function FoldTitle({ label }: { label: string }) {
  if (!label.endsWith(TAIL)) return <>{label}</>;
  return (
    <>
      {label.slice(0, -TAIL.length)}{" "}
      <span className="font-normal text-muted-foreground">{TAIL.slice(1)}</span>
    </>
  );
}

/**
 * The head of a data item: «Spent is computed differently» — no numbers,
 * they are the strip's and the tree's. An item that lives on several pages is named by the page it is on now
 * (`pageOf`): that page's element, the one the lens numbers; where the page
 * has none, by the first's.
 */
function DataHeadline({ entry }: { entry: DataEntry }) {
  const { label } = headlineOn(entry.root, entry.page, pageOf(entry));
  return <>{HEAD_TITLE[entry.root.verdict](label)}</>;
}

/**
 * «$3,924.24 → $5,222.24» for a text change, the label otherwise; and the line under it. A data item: the head of
 * its card and «Root cause · file:line · component», named by the page it is on now.
 */
export function headline(e: Entry): { main: React.ReactNode; sub: string } {
  if (isChecking(e)) return { main: CHECKING_WORDS, sub: "" };
  if (e.kind === "data") return { main: <DataHeadline entry={e} />, sub: e.gone ? GONE : "" };
  const d = describeSubject(e);
  if (e.kind === "api-headers" && !d.gone)
    return { main: d.title, sub: API_WORDS.headers.card(d.title, d.subtitle) };
  if (isElement(e) && e.item.repeat?.values)
    return { main: <FoldTitle label={d.title} />, sub: d.subtitle };
  if (d.change && !d.gone) {
    return { main: <WasNow {...d.change} />, sub: d.subtitle };
  }
  return { main: d.title, sub: d.subtitle };
}
