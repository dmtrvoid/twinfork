// The open change of a branch told as reasons: what it is, the way to it, and two rows of buttons — to decide (Accept,
// Comment) and to look (Show the way or Show again, Lens, Code). Accepted, it can be taken back; not shown, there is no accept: the
// main button brings the person to it (shown-of.ts, ReasonMainButton.tsx), or how to connect an agent is said.
import { Clock, Code2, Play, Search } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { type Anchor, anchorName } from "../../../../compare/anchor.js";
import { isByCode, type Place } from "../../../../compare/look-entry.js";
import { SHOW_WORDS } from "../../../../compare/show-words.js";
import {
  commandName,
  folderOf,
  isPointed,
  type ProjectCommand,
  type Step,
} from "../../../../compare/steps.js";
import { spanOf } from "../../../../reasons/span.js";
import type { Fragment, Reason, ReasonsFile } from "../../../../reasons/types.js";
import { offPage, type ResultLine } from "../../../../scenarios/replay-types.js";
import { CHANGE_WORDS } from "../../../../text/change-words.js";
import { COMMAND_WORDS } from "../../../../text/command-words.js";
import { LENS_WORDS } from "../../../../text/lens-words.js";
import { ELEMENT_GONE } from "../../../../text/one-version-words.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { OLD_DATA_WORDS, resetFailed } from "../../../../text/points-words.js";
import { SERVICE_LOG_WORDS } from "../../../../text/service-log-words.js";
import { TEXT_ANSWER_WORDS } from "../../../../text/text-answer-words.js";
import type { OldData } from "../fresh-play";
import { decides } from "../fresh-press";
import { useCanDecide, useCompare } from "../model";
import { usePointed } from "../review/ItemActions";
import { CardButton } from "./CardButton";
import { type About, CommentBox, type Draft, type Send } from "./CommentBox";
import { Decided } from "./Decided";
import { RecordWay } from "./EditCard";
import { ConnectAgent } from "./EditWhere";
import { PartsList, type PartsListProps } from "./PartsList";
import { NewChip, newWords } from "./ReasonLens";
import { ReasonMainButton } from "./ReasonMainButton";
import type { Main } from "./shown-of";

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
    case "hover":
      return `hover ${named(s.target)}`;
    case "input":
      return `«${s.value}» → ${named(s.target)}`;
    case "wait":
      return s.target ? `wait ${named(s.target)}` : `wait ${s.ms ?? 0} ms`;
    case "key":
      return "key" in s ? String(s.key) : "key";
    case "scroll":
      return `scroll ${named(s.target ?? undefined)}`;
    case "request":
      return (s.method ?? "GET") === "GET" ? `request ${s.path}` : `request ${s.method} ${s.path}`;
    case "date":
      return s.date === "real" ? "today" : `date ${s.date.replace("T", " ")}`;
    case "command":
      return `run «${commandName(s.run)}»`;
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

/** The steps do not bring to it: none, or they stopped by themselves — the agent's to mend. */
export const notReached = (
  reason: Pick<Reason, "scenario">,
  verdict: ResultLine | undefined,
): boolean => !reason.scenario || (!!verdict && !verdict.ok && !verdict.cancelled);

/**
 * What the button that shows the change is called; null — nothing shows it. A way with no step to point at is no way to a person:
 * once its place was `shown`, the press shows it again. Until then "again" would be untrue.
 */
export const wayWords = (reason: Reason, shown: boolean): string | null => {
  if (!reason.scenario) return null;
  const again = shown && !reason.scenario.steps.some(isPointed);
  return again ? SHOW_WORDS.again : SHOW_WORDS.slow;
};

/** The commands on the ways of a change. */
export interface CommandsOf {
  /** When the app itself runs them, each once. */
  when: string[];
  /** Not allowed yet: the person is asked, and the main button is their yes. */
  asked: ProjectCommand[];
  /** The versions work on databases Twinfork made. */
  databases: boolean;
}

export interface ReasonCardProps {
  /** The change's key. */
  id: string;
  reason: Reason;
  verdict: ResultLine | undefined;
  /** What the button that shows it is called (`wayWords`). */
  way: string | null;
  /** What its way runs, when it runs a command; null — it runs none. */
  commands: CommandsOf | null;
  /** The step of its way playing now (0-based; −1 — the start page); null — it does not play. */
  playing: number | null;
  isNew: boolean;
  accepted: boolean;
  /** What its main button does now. */
  main: Main;
  /** The agent was asked to show it, or a part of it nobody has seen, and has not answered with a commit yet. */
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
  onMain: () => void;
  onUndo: () => void;
  onShow: () => void;
  /** Its way was last played on other data than the review began with; null — on that very data, or not at all. */
  oldData: OldData | null;
  /** Puts that data back and shows it; null — there is none to put back. */
  onPutBack: (() => void) | null;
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
      {p.commands?.when.map((when) => (
        <div key={when} data-command-when className="mt-1 flex items-center gap-1.25 text-meta">
          <Clock aria-hidden className="size-3 shrink-0" /> {COMMAND_WORDS.when(when)}
        </div>
      ))}
      {!!p.commands?.asked.length && p.playing === null && <AskCommand {...p.commands} />}
      {reason.scenario ? (
        // Until the person has run it there is nothing to say of its steps.
        (!p.commands || verdict || p.playing !== null) && (
          <Way reason={reason} verdict={verdict} now={p.playing} />
        )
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
          {p.oldData && !verdict.cancelled ? (
            <OldDataSaid {...p} verdict={verdict} oldData={p.oldData} />
          ) : (
            <>Did not reach it: {stoppedBy(verdict)}</>
          )}
          {reason.scenario?.note && (
            <div className="text-muted-foreground">{reason.scenario.note}</div>
          )}
        </div>
      )}
      {verdict?.texts && p.playing === null && (
        <div className="mt-1 text-meta text-foreground">
          {TEXT_ANSWER_WORDS.differ(verdict.texts)}
        </div>
      )}
      {verdict?.logs && p.playing === null && (
        <div className="mt-1 text-meta text-foreground">
          {SERVICE_LOG_WORDS.differ(verdict.logs)}
        </div>
      )}
      {place && !offPage(verdict) && p.playing === null && !stopped && (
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
        {p.way && !(can && showsWhole(p)) && <WayButton words={p.way} onClick={p.onShow} />}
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

/** What the main button runs, before it does: the command whole, where it runs and what it can reach. */
function AskCommand({ asked, databases }: CommandsOf) {
  return (
    <div data-command-ask>
      <div className="mt-2 rounded border border-border bg-sunk px-2 py-1.5 text-meta">
        {COMMAND_WORDS.ask(asked.length)}
        {asked.map((c) => (
          <div key={`${folderOf(c)} ${c.run}`} className="mt-1 break-words">
            <code className="text-foreground">{c.run}</code>
            {folderOf(c) !== "." && <span className="text-muted-foreground"> · {folderOf(c)}</span>}
          </div>
        ))}
        <div className="mt-1 text-muted-foreground">{COMMAND_WORDS.reach(databases)}</div>
      </div>
      <div className="mt-1 text-meta text-muted-foreground">{COMMAND_WORDS.once(asked.length)}</div>
    </div>
  );
}

const stoppedBy = (v: ResultLine) => v.detail ?? `stopped at step ${v.stoppedAt}`;

/** Why the way did not get there: what it presses may be used up. The data can go back — what that takes, before it is pressed. */
function OldDataSaid({
  reason,
  verdict,
  oldData,
  accepted,
  onPutBack,
}: Pick<ReasonCardProps, "reason" | "accepted" | "onPutBack"> & {
  verdict: ResultLine;
  oldData: OldData;
}) {
  const step = reason.scenario?.steps[(verdict.stoppedAt ?? 0) - 1];
  const gone = step?.type === "click" && !!verdict.detail?.endsWith(ELEMENT_GONE);
  return (
    <>
      <div data-old-data={oldData.sure ? "changed" : "unsure"}>
        Did not reach it:{" "}
        {gone ? OLD_DATA_WORDS.gone(anchorName(step.target)) : `${stoppedBy(verdict)}.`}{" "}
        {oldData.sure ? OLD_DATA_WORDS.changed : OLD_DATA_WORDS.unsure}
      </div>
      {oldData.refused && <div role="alert">{resetFailed(oldData.refused)}</div>}
      {onPutBack && !accepted && (
        <div className="text-muted-foreground">{OLD_DATA_WORDS.takes}</div>
      )}
    </>
  );
}

/** «Show the way», or «Show again» (`wayWords`): in the card, and under the lens with the panel folded. */
export const WayButton = ({ words, onClick }: { words: string; onClick: () => void }) => (
  <CardButton of="record" data-show-reason onClick={onClick}>
    <Play className="fill-current" /> {words}
  </CardButton>
);

/** «Code», there and there; `pressed` — the code stands under the site. */
export const CodeButton = ({ pressed, onClick }: { pressed: boolean; onClick: () => void }) => (
  <CardButton of="code" data-code-reason aria-pressed={pressed} onClick={onClick}>
    <Code2 /> {CHANGE_WORDS.code}
  </CardButton>
);

/** The way to it is the main button: it stands with those that decide. */
export const showsWhole = ({ accepted, main }: { accepted: boolean; main: Main }): boolean =>
  !accepted && main.is === "show" && main.part === undefined;

/**
 * The row that decides: accepted — taken back; else its main button. On an older commit nothing decides, and while the comparison is
 * paused nothing is accepted, as an item's own buttons (review/ItemActions.tsx).
 */
function Decide(p: ReasonCardProps) {
  const { state } = useCompare();
  const can = useCanDecide();
  const pointed = { accept: usePointed("accept", p.id), remark: usePointed("remark", p.id) };
  const { reason, verdict, main } = p;
  const { agent } = state;
  const button = (of: Main, onPress: () => void, soft?: boolean) => (
    // The next change opens where this one stood: its «Accept» takes no press meant for the one before.
    <ReasonMainButton
      at="card"
      main={of}
      accept={CHANGE_WORDS.accept(reason.parts?.length ?? 0)}
      what={reason.name}
      way={p.way}
      soft={soft}
      pointed={pointed.accept}
      busy={p.busy}
      onPress={onPress}
    />
  );
  // Seen, and walked to again: the data did not let it — it can go back all the same.
  const back = main.is !== "put-back" && !!verdict && !verdict.ok && !verdict.cancelled;
  const nobody = main.is === "none" && !p.accepted;
  return (
    <>
      {nobody && p.asked && (
        <div className="mt-1 text-meta text-muted-foreground">{LADDER_WORDS.askedShow}</div>
      )}
      {nobody && agent && !agent.on && (
        <div className="mt-1">
          <ConnectAgent />
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.25 empty:hidden" data-reason-decide>
        {p.accepted ? (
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
          </>
        ) : (
          <>
            {button(main, p.onMain)}
            {/* R is «Show the way» where there is a way to play. */}
            {nobody && !agent?.on && !state.recording && <RecordWay keyed={!reason.scenario} />}
          </>
        )}
        {can && (
          <CardButton
            of="remark"
            data-comment-reason
            pointed={pointed.remark}
            aria-pressed={p.writing}
            onClick={() => p.onWrite(!p.writing)}
          >
            ✎ Comment
          </CardButton>
        )}
        {!p.accepted &&
          back &&
          p.oldData &&
          p.onPutBack &&
          button({ is: "put-back" }, p.onPutBack, true)}
      </div>
    </>
  );
}
