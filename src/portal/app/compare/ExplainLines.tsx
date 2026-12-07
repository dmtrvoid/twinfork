// A reworked element's inner changes as lines «was → is»: a sign coloured by what
// it means — the kind colours the page and the list already use — and the line's words. The card of the element and the
// card of a group draw them; the group's lines carry `of`, in how many members the line is said.
import { cn } from "@/lib/utils";
import type { ExplainLine } from "../../../compare/types.js";
import { EXPLAIN } from "../../../text/explain-words.js";
import { lookNamed } from "./kinds";

/** The sign's ink: − left, + came, → and ~ changed, ↔ a size or a place (the colour of «moved»). */
const INK: Record<ExplainLine["sign"], string> = {
  "−": lookNamed("removed").ink,
  "+": lookNamed("added").ink,
  "→": lookNamed("changed").ink,
  "~": lookNamed("changed").ink,
  "↔": lookNamed("moved").ink,
};

export function ExplainLines({
  lines,
  members,
  className,
}: {
  lines: ReadonlyArray<ExplainLine & { of?: number }>;
  /** A group's size: a line said by fewer members than this says in how many. */
  members?: number;
  className?: string;
}) {
  if (!lines.length) return null;
  return (
    <ul className={cn("m-0 flex list-none flex-col gap-1 p-0 text-ui text-foreground", className)}>
      {lines.map((l) => (
        <li
          key={`${l.sign}${l.shape}`}
          data-explain-line
          data-sign={l.sign}
          className="flex gap-1.75"
        >
          <span className={cn("w-3 shrink-0 text-center font-semibold", INK[l.sign])}>
            {l.sign}
          </span>
          <span className="min-w-0 flex-1">
            {l.text}
            {members !== undefined && l.of !== undefined && l.of < members && (
              <span className="text-muted-foreground">{EXPLAIN.inOf(l.of, members)}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
