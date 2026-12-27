// The branch accepted reason by reason: one list of its changes, one of them open (ReasonCard.tsx). Which one is open and what is
// done on it — open-change.tsx. A closed row says whether it is decided and has no buttons: only what the site shows is
// accepted. What cannot be shown, or is the same in both versions, is no card: its row stands in a block under them
// (PileBlocks.tsx). Twinfork's own list is a check under it.
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { StepMark } from "@/components/work";
import { cn } from "@/lib/utils";
import { untoldOf } from "../../../../review/told.js";
import { COMMENT_WORDS } from "../../../../text/comment-words.js";
import { untoldPieces } from "../../../../text/hold-words.js";
import { ListEnd } from "../review/ListEnd";
import { useToldWays } from "../review/ToldDecision";
import { useOpenChange } from "./open-change";
import { ReadBlock, SameBlock } from "./PileBlocks";
import { base, byLine, ReasonCard, span } from "./ReasonCard";

export function Reasons() {
  const { file, broken, rows, card, same, reads, cardAt, blocksAt, allDecided, saving, open } =
    useOpenChange();
  const atEnd = !!useToldWays()?.end;
  if (!file)
    return broken ? (
      <section data-section="reasons" className="px-1 pt-2 pb-2 text-meta text-amber-400">
        The agent's reasons could not be read — {broken}
      </section>
    ) : null;

  const untold = untoldOf(file);
  const cards = rows.filter((r) => r.pile === "card");
  return (
    <section data-section="reasons" className="pb-2">
      <div className="px-1 pt-2 text-ui text-foreground">{byLine(file)}</div>
      {untold.length > 0 ? (
        <div className="px-1 text-meta text-amber-400">
          {untoldPieces(untold.length)}:{" "}
          {untold.map((f) => [base(f.file), span(f)].filter(Boolean).join(" ")).join(", ")}
        </div>
      ) : (
        <div className="px-1 text-meta text-emerald-400">
          ✓ All {file.fragments.length} pieces of the diff are in a change
        </div>
      )}
      {file.errors?.map((e) => (
        <div key={e} className="px-1 text-meta text-amber-400">
          {e}
        </div>
      ))}
      {/* How many are accepted is the head's to say (review/ToldDecision.tsx). */}
      {/* All of them accepted is said under the list, by the merge — as soon as the review has the last press. */}
      {allDecided && !rows.some((r) => r.open) && !atEnd && !saving && (
        <div className="px-1 pt-2 pb-0.5 text-meta text-muted-foreground" data-reasons-done>
          All changes decided
        </div>
      )}
      <ul className="m-0 mt-1.5 list-none p-0">
        {cards.map((r) => (
          <li key={r.key}>
            <div
              ref={r.open ? cardAt : undefined}
              data-reason-focus={r.open ? r.n : undefined}
              className={cn(
                "scroll-my-1.5",
                r.open
                  ? "my-1 rounded-xl bg-pane px-2.25 pt-1 pb-2.5 ring-1 ring-muted-foreground ring-inset"
                  : r.settled
                    ? "rounded-md px-1.5 hover:bg-sunk"
                    : "my-0.75 rounded-md bg-pane px-1.5 ring-1 ring-border ring-inset hover:bg-sunk",
              )}
            >
              <button
                type="button"
                data-reason={r.n}
                aria-expanded={r.open}
                // One is always open: pressing it again folds nothing.
                aria-disabled={r.open || undefined}
                onClick={() => open(r.n)}
                className={cn(
                  "flex min-h-7 w-full items-center gap-1.75 rounded-md text-left text-ui",
                  FOCUS_OUTLINE,
                )}
              >
                {r.work === COMMENT_WORDS.inWork ? (
                  <StepMark state="now" size="sm" />
                ) : (
                  <Mark
                    done={r.accepted}
                    open={r.open}
                    said={r.said?.turn === "agent"}
                    miss={r.missed && !r.said}
                  />
                )}
                <span className="w-3 shrink-0 text-right text-muted-foreground tabular-nums">
                  {r.n}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1",
                    r.open ? "text-item font-semibold" : "truncate",
                    !r.open && r.accepted && "text-muted-foreground",
                  )}
                >
                  {r.name}
                </span>
                {r.work ? (
                  <span
                    data-row-work={r.work}
                    className={cn(
                      "text-meta font-normal",
                      r.work === COMMENT_WORDS.inWork ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {r.work}
                  </span>
                ) : r.open ? null : r.said ? (
                  <span
                    data-row-said={r.said.word}
                    className={cn(
                      "text-meta",
                      r.said.turn === "agent" ? "text-muted-foreground" : "text-foreground",
                    )}
                  >
                    {r.said.word}
                  </span>
                ) : (
                  r.missed &&
                  !r.accepted && <span className="text-meta text-amber-400">not reached</span>
                )}
              </button>
              {r.open && card && <ReasonCard {...card} />}
            </div>
          </li>
        ))}
      </ul>
      {(same || reads) && (
        <div ref={blocksAt} className="mt-1.5 flex flex-col gap-1.5">
          {same && <SameBlock {...same} />}
          {reads && <ReadBlock {...reads} />}
        </div>
      )}
      <ListEnd />
    </section>
  );
}

/** What a row says before its words: accepted, open, commented, not reached, or still to decide. */
function Mark(p: { done: boolean; open: boolean; said: boolean; miss: boolean }) {
  const [glyph, look] = p.done
    ? ["✓", "bg-kind-added text-kind-glyph"]
    : p.open
      ? ["●", "text-foreground"]
      : p.said
        ? ["✎", "bg-muted text-foreground"]
        : p.miss
          ? ["!", "bg-amber-900 text-amber-300"]
          : ["", "border border-dashed border-muted-foreground"];
  return (
    <span
      aria-hidden
      data-mark={p.done ? "accepted" : undefined}
      className={cn(
        "inline-grid size-3.5 shrink-0 place-items-center rounded-full text-[9px] font-bold",
        look,
      )}
    >
      {glyph}
    </span>
  );
}
