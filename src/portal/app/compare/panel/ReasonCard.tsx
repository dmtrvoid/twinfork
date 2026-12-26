// The open change of a branch told as reasons: what it is, the way to it, and two rows of buttons — to decide (Accept,
// Comment) and to look (Show the way, Lens, Code). Accepted, it can be taken back; not shown, the ladder of a change nobody
// has seen orders the main button (ladder.ts): the agent is asked to show it, or how to connect one is said.
import { Code2, Play, Search } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Anchor } from "../../../../compare/anchor.js";
import { isByCode, type Place } from "../../../../compare/look-entry.js";
import { SHOW_WORDS } from "../../../../compare/show-words.js";
import type { Step } from "../../../../compare/steps.js";
import { spanOf } from "../../../../reasons/span.js";
import type { Fragment, Reason, ReasonsFile } from "../../../../reasons/types.js";
import type { ResultLine } from "../../../../scenarios/replay-types.js";
import { CHANGE_WORDS } from "../../../../text/change-words.js";
import { LENS_WORDS } from "../../../../text/lens-words.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../../text/unavailable-words.js";
import { decides } from "../fresh-press";
import { useCanAccept, useCanDecide, useCompare } from "../model";
import { usePointed } from "../review/ItemActions";
import { CardButton } from "./CardButton";
import { type About, CommentBox, type Draft, type Send } from "./CommentBox";
import { Decided } from "./Decided";
import { RecordWay } from "./EditCard";
import { ConnectAgent } from "./EditWhere";
import { PartsList, type PartsListProps } from "./PartsList";
import { NewChip, newWords } from "./ReasonLens";

// --- words ---------------------------------------------------------------------------------------------------------------

export const base = (path: string) => path.split("/").pop() ?? path;
/** Where a piece is in its file; nothing — a piece with no changed lines, said by the file alone. */
export function span(f: Fragment): string {
  const s = spanOf(f);
  switch (s.is) {
    case "file":
      return s.added ? "new file" : "";
    case "new":
      return "new file";
    case "lines":
      return `${s.start}–${s.end}`;
    case "removed":
      return `−${s.oldStart}–${s.oldEnd}`;
  }
}

export function byLine(file: ReasonsFile): string {
  const b = file.by;
  const who =
    b.who === "agent" ? "the branch's agent" : [b.model, b.effort].filter(Boolean).join(" · ");
  const extra = [b.seconds != null && `${b.seconds} s`, b.usd != null && `≈ $${b.usd}`]
    .filter(Boolean)
    .join(" · ");
  return `Explained by ${who}${extra ? ` · ${extra}` : ""}`;
}

const named = (a: Anchor | undefined): string =>
  a ? `«${a.text ?? a.testid ?? a.id ?? a.name ?? a.role ?? a.tag ?? "?"}»` : "the page";

/** The place of a change: found by its code it is the element on the screen, not what the agent called it. */
const placeWords = (p: Place): string => (isByCode(p) && !p.text ? p.label : named(p));

/** A step as a chip: what the person would press. */
function stepWords(s: Step): string {
  switch (s.type) {
    case "goto":
      return s.path;
    case "click":
      return named(s.target).slice(1, -1);
    case "input":
      return `«${s.value}» → ${named(s.target)}`;
    case "wait":
      return s.target ? `wait ${named(s.target)}` : `wait ${s.ms ?? 0} ms`;
    case "key":
      return "key" in s ? String(s.key) : "key";
    case "scroll":
      return `scroll ${named(s.target ?? undefined)}`;
    default:
      return s.type;
  }
}

// --- the parts -----------------------------------------------------------------------------------------------------------

/**
 * The way as chips: ▶ the step on its way now, ✓ done in both versions, ⑂ the branch's alone past where base has no such
 * element. `now` — the step playing (0-based), null — none is.
 */
function Way({
  reason,
  verdict,
  now,
}: {
  reason: Reason;
  verdict: ResultLine | undefined;
  now: number | null;
}) {
  const steps = reason.scenario?.steps ?? [];
  const alone = verdict?.reached ? verdict.reached.at - 1 : Number.POSITIVE_INFINITY;
  const stopped = verdict && !verdict.ok ? (verdict.stoppedAt ?? 0) - 1 : -1;
  const signOf = (i: number): string => {
    if (i === now) return "▶";
    if (i === stopped) return "✗";
    if (i >= alone) return "⑂";
    return verdict || (now !== null && i < now) ? "✓" : "·";
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      {steps.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the steps of one scenario never move
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <span className="text-caption text-muted-foreground">→</span>}
          <span
            data-step-now={i === now ? "" : undefined}
            className={cn(
              "rounded px-1.5 text-meta leading-4.5",
              i === now
                ? "bg-muted font-medium text-foreground"
                : i === stopped
                  ? "bg-amber-950 text-amber-300"
                  : i >= alone
                    ? "bg-violet-950 text-violet-200"
                    : "bg-sunk text-foreground",
            )}
          >
            {signOf(i)} {stepWords(s)}
          </span>
        </span>
      ))}
    </div>
  );
}

/** Nobody saw it: it has no steps, or they stopped on the way (the person's own «Stop» too). */
export const notSeen = (
  reason: Pick<Reason, "scenario">,
  verdict: ResultLine | undefined,
): boolean => !reason.scenario || (!!verdict && !verdict.ok);

/** The steps do not bring to it: none, or they stopped by themselves — the agent's to mend. */
export const notReached = (reason: Reason, verdict: ResultLine | undefined): boolean =>
  notSeen(reason, verdict) && !verdict?.cancelled;

export interface ReasonCardProps {
  /** The change's key. */
  id: string;
  reason: Reason;
  verdict: ResultLine | undefined;
  /** The step of its way playing now (0-based; −1 — the start page); null — it does not play. */
  playing: number | null;
  isNew: boolean;
  accepted: boolean;
  /** The agent was asked to show it, and has not answered with a commit yet. */
  asked: boolean;
  /** The card's comment box is open. */
  writing: boolean;
  /** What the open box is about; null — the whole change. */
  about: About | null;
  draft: Draft;
  /** What was said on it, and the agent's answers. */
  thread: ReactNode;
  /** Its code stands under the site. */
  codeOpen: boolean;
  /** The lens is open; null — nothing of the change on screen has one, or it would show it no larger than the page does. */
  lens: boolean | null;
  /** What is inside a change as large as the screen, listed here; null — the parts are rows under the site, or it has none. */
  parts: PartsListProps | null;
  /** The parts' rows stand under the site now. */
  below: boolean;
  /** A word to the review is on its way. */
  busy: boolean;
  /** What the review refused last. */
  error: string | null;
  onAccept: () => void;
  onUndo: () => void;
  onAsk: () => void;
  onShow: () => void;
  onLens: () => void;
  onCode: () => void;
  onWrite: (open: boolean) => void;
  /** A decision of the agent was pressed: the comment is about it. */
  onDecision: (what: string) => void;
  /** The comment is of the whole change again. */
  onWhole: () => void;
  onComment: Send;
}

export function ReasonCard(p: ReasonCardProps) {
  const { reason, verdict } = p;
  const stopped = !!verdict && !verdict.ok;
  const place = verdict?.byCode ?? reason.scenario?.look;
  const parts = reason.parts?.length ?? 0;
  const can = useCanDecide();
  return (
    <div data-reason-body>
      {(p.isNew || (parts > 0 && !p.parts)) && (
        <div
          data-reason-new={p.isNew ? "" : undefined}
          className="mt-0.5 text-meta text-muted-foreground"
        >
          {p.isNew && <NewChip />} {newWords(p.isNew, parts)}
          {parts > 0 && p.below && ", each in the lens below ↓"}
        </div>
      )}
      {reason.what && <div className="text-meta text-muted-foreground">{reason.what}</div>}
      {reason.scenario ? (
        <Way reason={reason} verdict={verdict} now={p.playing} />
      ) : (
        <div className="mt-2 text-meta text-amber-400">
          No steps to reach it: look for it yourself.
        </div>
      )}
      {verdict?.reached && (
        <div className="mt-1 text-meta text-violet-300">
          ⑂ only the branch has it — base stays where it was
        </div>
      )}
      {stopped && (
        <div className="mt-1 text-meta text-amber-400">
          Did not reach it: {verdict.detail ?? `stopped at step ${verdict.stoppedAt}`}
          {reason.scenario?.note && (
            <div className="text-muted-foreground">{reason.scenario.note}</div>
          )}
        </div>
      )}
      {place && p.playing === null && !stopped && (
        <div className="mt-1 text-meta text-foreground">Look at {placeWords(place)}</div>
      )}
      <Decided decisions={reason.decisions} about={p.about} onPick={p.onDecision} />
      {p.thread}
      <Decide {...p} />
      {p.writing && can && (
        <CommentBox
          label={`Comment on «${reason.name}»`}
          about={p.about}
          onWhole={p.onWhole}
          draft={p.draft}
          onSend={p.onComment}
          onDone={() => p.onWrite(false)}
        />
      )}
      {p.error && (
        <div role="alert" className="mt-1 text-meta text-danger">
          {p.error}
        </div>
      )}
      {p.parts && <PartsList {...p.parts} />}
      <div className="mt-2.25 flex flex-wrap gap-1.25 border-t border-border pt-2" data-reason-look>
        {reason.scenario && <WayButton onClick={p.onShow} />}
        {p.lens !== null && (
          <CardButton of="lens" data-lens-reason aria-pressed={p.lens} onClick={p.onLens}>
            <Search /> {LENS_WORDS.button}
          </CardButton>
        )}
        <CodeButton pressed={p.codeOpen} onClick={p.onCode} />
      </div>
    </div>
  );
}

/** «Show the way»: in the card, and under the lens with the panel folded. */
export const WayButton = ({ onClick }: { onClick: () => void }) => (
  <CardButton of="record" data-show-reason onClick={onClick}>
    <Play className="fill-current" /> {SHOW_WORDS.slow}
  </CardButton>
);

/** «Code», there and there; `pressed` — the code stands under the site. */
export const CodeButton = ({ pressed, onClick }: { pressed: boolean; onClick: () => void }) => (
  <CardButton of="code" data-code-reason aria-pressed={pressed} onClick={onClick}>
    <Code2 /> {CHANGE_WORDS.code}
  </CardButton>
);

/**
 * The row that decides: accepted — taken back; seen — accepted; not seen — the rung's main button, the accept quiet. On an older
 * commit nothing decides, and while the comparison is paused nothing is accepted, as an item's own buttons (review/ItemActions.tsx).
 */
function Decide(p: ReasonCardProps) {
  const { state } = useCompare();
  const can = useCanDecide();
  const paused = !useCanAccept();
  const pointed = { accept: usePointed("accept", p.id), remark: usePointed("remark", p.id) };
  const { reason, verdict } = p;
  const parts = reason.parts?.length ?? 0;
  const blind = !p.accepted && notSeen(reason, verdict);
  const missed = blind && notReached(reason, verdict);
  const agent = state.agent;
  const canAsk = can && missed && !!agent?.on && !p.asked;
  // The next change opens where this one stood: its «Accept» takes no press meant for the one before.
  const accepts = {
    ...decides(`accept ${reason.name}`),
    pointed: pointed.accept,
    disabled: paused,
    title: paused ? PAUSED_ACCEPT_HINT : undefined,
  };
  const comment = can && (
    <CardButton
      of="remark"
      data-comment-reason
      pointed={pointed.remark}
      aria-pressed={p.writing}
      onClick={() => p.onWrite(!p.writing)}
    >
      ✎ Comment
    </CardButton>
  );
  const row = (children: ReactNode) => (
    <div className="mt-2 flex flex-wrap items-center gap-1.25" data-reason-decide>
      {children}
    </div>
  );
  if (p.accepted)
    return row(
      <>
        <span data-reason-accepted className="mr-0.5 text-ui font-medium text-emerald-400">
          ✓ Accepted
        </span>
        {can && (
          <Button
            size="22"
            variant="soft"
            data-undo-reason
            onClick={p.onUndo}
            {...decides(`undo ${reason.name}`)}
          >
            Undo accept
          </Button>
        )}
        {comment}
      </>,
    );
  if (!blind)
    return (
      can &&
      row(
        <>
          <CardButton
            of="accept"
            variant="pri"
            data-accept-reason
            onClick={p.onAccept}
            {...accepts}
          >
            {CHANGE_WORDS.accept(parts)}
          </CardButton>
          {comment}
        </>,
      )
    );
  return (
    <>
      {missed && p.asked && (
        <div className="mt-1 text-meta text-muted-foreground">{LADDER_WORDS.askedShow}</div>
      )}
      {missed && agent && !agent.on && (
        <div className="mt-1">
          <ConnectAgent />
        </div>
      )}
      {row(
        <>
          {canAsk && (
            <Button
              size="22"
              variant="pri"
              data-ask-reason
              disabled={p.busy}
              onClick={p.onAsk}
              {...decides(`ask ${reason.name}`)}
            >
              ✎ {LADDER_WORDS.askShow}
            </Button>
          )}
          {/* R is «Show the way» where there is a way to play. */}
          {missed && !agent?.on && !state.recording && <RecordWay keyed={!reason.scenario} />}
          {comment}
          {can && (
            <CardButton
              of="accept"
              variant="ghost"
              data-accept-reason
              onClick={p.onAccept}
              {...accepts}
            >
              {CHANGE_WORDS.acceptUnseen(parts)}
            </CardButton>
          )}
        </>,
      )}
    </>
  );
}
