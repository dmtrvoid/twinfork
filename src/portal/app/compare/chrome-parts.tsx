// The parts the canvas's chrome is drawn from: the icon button of 22 with its hint, the version switch in both
// of its places (the toolbar and the floating pill), the leader's indicator. One module, so the toolbar, the
// pill and the narrow line say the same words and take the same classes.
import type { ComponentProps, ReactNode } from "react";
import { toggleVariants } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import type { PairView } from "../../../compare/view.js";
import { LEADER_WORDS } from "../../../text/canvas-words.js";
import { branchWord } from "../../../text/older-words.js";
import { SIDE_BG } from "./kinds";
import { useCompare } from "./model";

/** The words of the version switch: what was and what became. */
const SIDE_WORD = { base: ["Before", "base"], branch: ["After", "branch"] } as const;

/** A tool's word: shown where the toolbar is wide enough for the address to keep its place, else its hint says it. */
export const TOOL_WORD = "hidden text-ui font-medium whitespace-nowrap @min-[860px]:inline";
/** A word that gives its place to a crowded toolbar's address. */
export const WORD_YIELDS = "@max-[979px]:group-data-crowded/toolbar:hidden";
/** The tool that has one: the icon and the word in a row. */
export const TOOL_WITH_WORD =
  "@min-[860px]:flex @min-[860px]:w-auto @min-[860px]:items-center @min-[860px]:gap-1.25 @min-[860px]:px-1.75";

/** A button that is off and says why by its `title`: the pointer reaches it, and it does not light up as one that can be pressed. */
export const OFF_SAYS_WHY =
  "disabled:pointer-events-auto disabled:hover:bg-transparent disabled:hover:text-muted-foreground";

/**
 * An icon button of the chrome, 22: quiet grey, a hover fill; a toggle that is on is sunk with a
 * hairline. The hint (the tooltip, key in quiet mono) is on hover and focus; the accessible name is `label`.
 */
export function IconTool({
  label,
  hint,
  keyHint,
  pressed,
  word,
  wordYields = false,
  children,
  className,
  ...rest
}: {
  label: string;
  /** The icon's word beside it, where the toolbar has the room (`TOOL_WORD`): a sign nobody reads alone. */
  word?: string;
  /** The word goes first when the toolbar is crowded (`data-crowded`). */
  wordYields?: boolean;
  /** What the tooltip says when it is not the label alone («Resetting…», «Logged out»). */
  hint?: ReactNode;
  keyHint?: string;
  /** A toggle: `aria-pressed` and `data-state`. Left out — a plain button. */
  pressed?: boolean;
} & Omit<ComponentProps<"button">, "aria-label" | "title">) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={pressed}
          data-state={pressed === undefined ? undefined : pressed ? "on" : "off"}
          className={cn(
            "grid size-5.5 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-45 [&_svg:not([class*='size-'])]:size-3.25",
            FOCUS_OUTLINE,
            word && TOOL_WITH_WORD,
            pressed && "bg-sunk text-foreground ring-1 ring-border ring-inset",
            className,
          )}
          {...rest}
        >
          {children}
          {word && <span className={cn(TOOL_WORD, wordYields && WORD_YIELDS)}>{word}</span>}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {hint ?? label}
        {keyHint && <span className="font-mono font-normal opacity-60">{keyHint}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * «Before · base / After · branch» (overlay): the pill of two segments, the version on top lit. The pill's own
 * copy in the floating bar shows the short words (`short`: «Before», «After», compact-5).
 */
export function VersionSwitch({ short = false }: { short?: boolean }) {
  const { state, actions } = useCompare();
  return (
    <ToggleGroup
      type="single"
      variant="pill"
      size="20"
      spacing={0}
      value={state.top}
      onValueChange={(v) => v && actions.setTop(v as "base" | "branch")}
      aria-label="Version on top"
    >
      {(["base", "branch"] as const).map((side) => (
        <ToggleGroupItem key={side} value={side}>
          <span className={cn("size-1.5 rounded-full", SIDE_BG[side])} aria-hidden />
          {SIDE_WORD[side][0]}
          {!short && (
            <span
              className={cn(
                "font-normal text-muted-foreground",
                // a crowded toolbar: «Before» and «After» say it, the name keeps the rest; an older commit stays said
                side === "branch" && state.pair?.older
                  ? "font-mono text-kind-changed-ink"
                  : "@max-[979px]:group-data-crowded/toolbar:sr-only",
              )}
            >
              {side === "branch"
                ? branchWord(state.pair?.older)
                : (state.pair?.start?.from ?? SIDE_WORD[side][1])}
            </span>
          )}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/**
 * Side by side: «Leader» and two segments, the one with the real cursor lit — an indicator, not a switch (the leader follows the cursor, nobody picks it). The hint says so.
 */
export function Leader() {
  const { state } = useCompare();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          data-testid="leader"
          data-leader={state.leader}
          className="flex shrink-0 items-center gap-1.5 text-ui text-muted-foreground"
        >
          {LEADER_WORDS.label}
          <div className="flex rounded-full bg-sunk p-0.5 ring-1 ring-border ring-inset">
            {(["base", "branch"] as const).map((side) => (
              <span
                key={side}
                data-state={state.leader === side ? "on" : "off"}
                className={cn(
                  toggleVariants({ variant: "pill", size: "20" }),
                  "pointer-events-none",
                )}
              >
                <span className={cn("size-1.5 rounded-full", SIDE_BG[side])} aria-hidden />
                {side === "branch" ? branchWord(state.pair?.older) : side}
              </span>
            ))}
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent side="bottom">{LEADER_WORDS.hint}</TooltipContent>
    </Tooltip>
  );
}

function sha7(s: string) {
  return s.slice(0, 7);
}

function InfoRow({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <dt className="w-20 shrink-0 text-muted-foreground">{k}</dt>
      <dd className="m-0 min-w-0 font-mono text-caption whitespace-nowrap">{children}</dd>
    </div>
  );
}

function portOf(origin: string): string {
  try {
    return new URL(origin).port || origin;
  } catch {
    return origin;
  }
}

/** The body of «About environments»: the branch, the commits, the databases and the ports of both versions. */
export function EnvironmentsInfo({ view }: { view: PairView }) {
  const start = useCompare().state.pair?.start;
  return (
    <>
      <h2 className="mb-1.5 text-meta font-medium text-muted-foreground">About environments</h2>
      <dl className="m-0 flex flex-col gap-1.5">
        <InfoRow k="branch">{view.branch}</InfoRow>
        <InfoRow k="base">
          {sha7(view.sides.base.sha)} · {start?.from ?? "merge-base"}
        </InfoRow>
        <InfoRow k="branch commit">{sha7(view.sides.branch.sha)}</InfoRow>
        {view.sides.base.db && (
          <InfoRow k="base DB">
            {view.sides.base.db.cluster} :{view.sides.base.db.port}
          </InfoRow>
        )}
        {view.sides.branch.db && (
          <InfoRow k="branch DB">
            {view.sides.branch.db.cluster} :{view.sides.branch.db.port}
          </InfoRow>
        )}
        {view.apps.map((a) => (
          <InfoRow key={a.service} k={a.service}>
            base :{portOf(a.base)} · branch :{portOf(a.branch)}
          </InfoRow>
        ))}
      </dl>
    </>
  );
}

/** The width of the environments' body: the longest value (the database cluster's name) on one line. */
export const ENVIRONMENTS_WIDTH = "w-90";
