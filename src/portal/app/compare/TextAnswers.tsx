// The server's answers in text a change's way ended at (compare/text-answer.ts), over the live windows: the lines that differ, each
// version's in its own window, what differs in them marked. No page shows them; the pages are back once the person goes on.
import { useRef } from "react";
import { cn } from "@/lib/utils";
import type { TextDiff, TextLine } from "../../../compare/text-answer.js";
import { TEXT_ANSWER_WORDS } from "../../../text/text-answer-words.js";
import { SIDES, type Side } from "../../../types.js";
import { type ViewLayout, visibleBox } from "./geometry";
import { useCompare } from "./model";

/** Both are at the same lines, as the pages are at the same place. */
export function scrollTogether(panes: Partial<Record<Side, HTMLElement | null>>, from: Side) {
  const at = panes[from];
  for (const side of SIDES) {
    const pane = panes[side];
    if (at && pane && side !== from) pane.scrollTop = at.scrollTop;
  }
}

export function TextAnswers({ layout }: { layout: ViewLayout }) {
  const { state } = useCompare();
  const { texts } = state.scenarios;
  const panes = useRef<Partial<Record<Side, HTMLElement | null>>>({});
  if (!texts) return null;
  return (state.mode === "split" ? SIDES : [state.top]).map((side, n) => {
    const box = visibleBox(layout, n === 0 ? 0 : 1);
    return (
      <section
        key={side}
        ref={(el) => {
          panes.current[side] = el;
        }}
        data-text-answer={side}
        aria-label={`${side}: ${texts.map((t) => TEXT_ANSWER_WORDS.head(t.path)).join(", ")}`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolled by the keyboard
        tabIndex={0}
        onScroll={() => scrollTogether(panes.current, side)}
        className="absolute z-5 overflow-y-auto bg-sheet font-mono text-meta text-sheet-foreground"
        style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
      >
        {texts.map((t, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the answers of one way never move
          <DiffRows key={i} of={t} side={side} head={TEXT_ANSWER_WORDS.head(t.path)} numbered />
        ))}
      </section>
    );
  });
}

/** `nothing` — said where this version has no line at all; `numbered` — a line is known by its number. */
export function DiffRows({
  of,
  side,
  head,
  nothing,
  numbered,
}: {
  of: TextDiff;
  side: Side;
  head: string;
  nothing?: string;
  numbered?: boolean;
}) {
  const none = nothing && of.rows.every((r) => r.is === "differs" && !r[side]);
  const left = of.lines - of.rows.filter((r) => r.is === "differs").length;
  return (
    <>
      <h2 className="sticky top-0 truncate border-b border-sheet-line bg-sheet px-3.5 py-2 font-sans font-semibold">
        {head}
      </h2>
      {none && <div className="px-3.5 py-1.5 text-sheet-quiet">{nothing}</div>}
      {(none ? [] : of.rows).map((r, i) =>
        r.is === "alike" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the rows of one answer never move
          <div key={i} className="px-3.5 py-1.5 text-sheet-quiet">
            {TEXT_ANSWER_WORDS.alike(r.lines)}
          </div>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same
          <Line key={i} line={r[side]} numbered={numbered} />
        ),
      )}
      {left > 0 && !none && (
        <div className="px-3.5 py-1.5 text-sheet-quiet">{TEXT_ANSWER_WORDS.more(left)}</div>
      )}
    </>
  );
}

/** null — this version has no such line: its row stands empty, the rest stay beside each other. */
function Line({ line, numbered }: { line: TextLine | null; numbered: boolean | undefined }) {
  return (
    <div
      data-text-line={line?.n}
      className={cn("px-3.5 py-1.5 break-words", line ? "bg-sheet-differs" : "bg-sheet-line")}
    >
      {line ? (
        <>
          {numbered && <span className="mr-2 text-sheet-quiet">{line.n}</span>}
          {line.before}
          {line.differs && (
            <mark className="rounded-sm bg-sheet-mark px-0.5 text-inherit">{line.differs}</mark>
          )}
          {line.after}
        </>
      ) : (
        "\u00a0"
      )}
    </div>
  );
}
