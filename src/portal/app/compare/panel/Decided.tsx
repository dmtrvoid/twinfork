// What the agent settled without the person, over the buttons that take it: in the card of the change, in the row of a part that is
// open. A line pressed is what the comment is about; to agree nothing is pressed — «Accept» takes them with the change. It is
// what the agent named, never said to be all of it.
import { useLayoutEffect, useRef, useState } from "react";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import type { Decision } from "../../../../reasons/types.js";
import { COMMENT_WORDS } from "../../../../text/comment-words.js";
import { useCanDecide } from "../model";
import { type About, decisionIn } from "./CommentBox";

/** So many are read before the buttons; the most important come first. */
const FIRST = 4;

const LINE = "relative -mx-1.25 block rounded-md py-0.75 pr-1.25 pl-4 text-left text-ui";

export function Decided({
  decisions = [],
  about,
  onPick,
  className,
}: {
  decisions?: readonly Decision[];
  /** What the open comment is about; null — the whole, or no box is open. */
  about: About | null;
  onPick: (what: string) => void;
  className?: string;
}) {
  const can = useCanDecide();
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // Opened out, the lines are in sight.
  useLayoutEffect(() => {
    if (all) list.current?.scrollIntoView({ block: "nearest" });
  }, [all]);
  if (!decisions.length) return null;
  const shown = all ? decisions : decisions.slice(0, FIRST);
  const more = decisions.length - shown.length;
  const on = decisionIn(about);
  return (
    <div data-decided className={cn("mt-2.25 border-t border-border pt-2", className)}>
      <div className="text-meta font-medium text-muted-foreground">{COMMENT_WORDS.decided}</div>
      <ul ref={list} className="m-0 mt-0.5 flex list-none flex-col gap-0.5 p-0">
        {shown.map(({ what }) => {
          const words = (
            <>
              <i
                aria-hidden
                className="absolute top-2.5 left-1.25 size-1 rounded-full bg-muted-foreground"
              />
              {what}
            </>
          );
          return (
            <li key={what} data-decision>
              {can ? (
                <button
                  type="button"
                  aria-pressed={on === what}
                  title={COMMENT_WORDS.onDecision}
                  onClick={() => onPick(what)}
                  className={cn(
                    LINE,
                    "w-[calc(100%+0.625rem)] cursor-pointer hover:bg-sunk",
                    "aria-pressed:bg-muted aria-pressed:ring-1 aria-pressed:ring-foreground aria-pressed:ring-inset",
                    FOCUS_OUTLINE,
                  )}
                >
                  {words}
                </button>
              ) : (
                <span className={LINE}>{words}</span>
              )}
            </li>
          );
        })}
      </ul>
      {more > 0 && (
        <button
          type="button"
          data-more-decided
          onClick={() => setAll(true)}
          className={cn(
            "mt-0.5 cursor-pointer rounded-md px-2.75 text-meta text-muted-foreground hover:text-foreground",
            FOCUS_OUTLINE,
          )}
        >
          {COMMENT_WORDS.moreDecided(more)}
        </button>
      )}
    </div>
  );
}
