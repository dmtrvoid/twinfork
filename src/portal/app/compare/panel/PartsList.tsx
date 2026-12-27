// What is inside a change as large as the screen, in its card: a lens would show it no larger than the page does, so the way in
// is this list. Each row is one thing with the number it has on the site; pressing it shows it — on the site itself, or, small,
// in the lens (the row says which). A part the agent named is commented on its row and, once it was shown, accepted there; what
// Twinfork found by itself is only looked at.
import { Search } from "lucide-react";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import type { ItemKind } from "../../../../compare/protocol.js";
import type { Decision } from "../../../../reasons/types.js";
import { PART_WORDS } from "../../../../text/part-words.js";
import { decides } from "../fresh-press";
import { lookOf } from "../kinds";
import { useCanDecide } from "../model";
import { type About, CommentBox, type SaidText } from "./CommentBox";
import { Decided } from "./Decided";
import { useAcceptWaits } from "./ReasonMainButton";
import type { Shown } from "./shown-of";

export interface PartLine {
  name: string;
  /** Its kind on this screen; null — it is not here. */
  kind: ItemKind | null;
  accepted: boolean;
  /** Was it shown: only then it is accepted. */
  shown: Shown;
  /** Small on the page: the lens opens on it. */
  zooms: boolean;
  /** It is on a screen of its own: its way is played. */
  elsewhere: boolean;
  /** What the agent settled in it by itself: read where the row is open. */
  decisions?: readonly Decision[];
}

export interface PartsListProps {
  /** Of the change: what a press is meant for. */
  of: string;
  rows: PartLine[];
  /** The agent named them; false — Twinfork found them. */
  named: boolean;
  chosen: number | null;
  /** The row whose comment box is open. */
  writing: number | null;
  onChoose: (part: number) => void;
  onShow: (part: number) => void;
  onAccept: (part: number) => void;
  onWrite: (part: number | null) => void;
  onComment: (part: number, said: SaidText) => Promise<boolean>;
  /** What of the part the person is on its box is about, here or in the lens; null — the whole part. */
  about: About | null;
  onWhole: () => void;
  onDecision: (part: number, what: string) => void;
}

const ICON =
  "grid size-5.5 shrink-0 place-items-center rounded-md text-foreground hover:bg-background";

export function PartsList(p: PartsListProps) {
  const can = useCanDecide();
  const waits = useAcceptWaits();
  return (
    <div data-parts-list className="mt-2.5">
      <div className="text-meta text-muted-foreground">
        {p.named ? PART_WORDS.inside : PART_WORDS.found} · {p.rows.length}
      </div>
      <ol className="m-0 mt-0.5 list-none p-0">
        {p.rows.map((r, j) => {
          const on = p.chosen === j;
          const off = !r.kind && !r.elsewhere;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one telling never move
            <li key={j} data-part-row={j + 1} data-chosen={on ? "" : undefined}>
              <div
                className={cn(
                  "-mx-1 flex items-center gap-1 rounded-md pr-1",
                  on ? "bg-muted" : !off && "hover:bg-sunk",
                )}
              >
                <button
                  type="button"
                  aria-pressed={on}
                  disabled={off}
                  onClick={() => (r.elsewhere ? p.onShow(j) : p.onChoose(j))}
                  className={cn(
                    "flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left text-ui",
                    FOCUS_OUTLINE,
                  )}
                >
                  <span
                    className={cn(
                      "inline-grid size-4.5 shrink-0 place-items-center rounded-full text-caption font-bold tabular-nums",
                      r.accepted
                        ? "bg-foreground text-background"
                        : r.kind
                          ? cn(lookOf(r.kind).dot, "text-kind-glyph")
                          : "bg-sunk text-foreground ring-1 ring-border ring-inset",
                    )}
                  >
                    {j + 1}
                  </span>
                  <span
                    className={cn("min-w-0 flex-1", (r.accepted || off) && "text-muted-foreground")}
                  >
                    {r.name}
                  </span>
                  {r.elsewhere ? (
                    <span className="shrink-0 text-meta text-violet-300">▸ Show</span>
                  ) : off ? (
                    <span className="shrink-0 text-caption text-muted-foreground">
                      {PART_WORDS.away}
                    </span>
                  ) : (
                    r.zooms &&
                    !on && (
                      <Search
                        role="img"
                        aria-label={PART_WORDS.zooms}
                        data-part-zooms
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                    )
                  )}
                </button>
                {r.accepted && (
                  <span data-part-accepted className="shrink-0 text-meta text-emerald-400">
                    ✓ Accepted
                  </span>
                )}
                {on && p.named && can && (
                  <>
                    <button
                      type="button"
                      data-part-comment
                      title={PART_WORDS.comment}
                      aria-label={`${PART_WORDS.comment}: ${r.name}`}
                      onClick={() => p.onWrite(p.writing === j ? null : j)}
                      className={cn(ICON, FOCUS_OUTLINE)}
                    >
                      ✎
                    </button>
                    {!r.accepted && r.shown !== "no" && (
                      <button
                        type="button"
                        data-part-accept
                        disabled={!!waits(r.shown)}
                        title={waits(r.shown) ?? PART_WORDS.accept}
                        aria-label={`${PART_WORDS.accept}: ${r.name}`}
                        onClick={() => p.onAccept(j)}
                        {...decides(`accept ${p.of} ${r.name}`)}
                        className={cn(ICON, FOCUS_OUTLINE, "disabled:opacity-50")}
                      >
                        ✓
                      </button>
                    )}
                  </>
                )}
              </div>
              {on && (
                <Decided
                  decisions={r.decisions}
                  about={p.about}
                  onPick={(what) => p.onDecision(j, what)}
                  className="mt-0.5 mb-1.5 border-t-0 px-1 pt-0"
                />
              )}
              {p.writing === j && can && (
                <CommentBox
                  label={`Comment on «${r.name}»`}
                  about={p.about}
                  onWhole={p.onWhole}
                  onSend={(said) => p.onComment(j, said)}
                  onDone={() => p.onWrite(null)}
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
