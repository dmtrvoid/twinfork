// The top chrome of the agent's narrow window, one line: the version switch «Before / After · branch», the branch and the path, the login,
// «⋯» with what the line has no room for (CanvasMenuItems.tsx) and the decision about the branch. Progress and
// «Accept» live in the item panel below, the same as in the full portal (panel/Panel.tsx). No split view.
import { cn } from "@/lib/utils";
import { branchWord, short } from "../../../text/older-words.js";
import { CanvasMenu } from "./CanvasMenuItems";
import { SIDE_BG } from "./kinds";
import { LoginMenu } from "./LoginMenu";
import { useCompare } from "./model";
import { CommitPicker } from "./older";
import { DecisionItems } from "./review/DecisionBar";
import { RecordPill } from "./scenarios/RecordButton";

export function NarrowTop({ hash }: { hash: string }) {
  const { state, actions } = useCompare();
  const older = state.pair?.older;
  const seg = (side: "base" | "branch") => (
    <button
      type="button"
      aria-pressed={state.top === side}
      onClick={() => actions.setTop(side)}
      className={cn(
        "inline-flex h-5 items-center gap-1.25 rounded-full px-2 text-ui whitespace-nowrap",
        state.top === side
          ? "bg-pane font-medium text-foreground shadow-chosen"
          : "text-muted-foreground",
      )}
    >
      <span className={cn("size-1.5 rounded-full", SIDE_BG[side])} aria-hidden />
      {side === "base" ? "Before" : "After"}
      {state.top === side && (
        <span className="font-normal text-muted-foreground">
          {side === "base" ? "base" : branchWord(older)}
        </span>
      )}
    </button>
  );
  return (
    <div className="flex h-8.5 items-center gap-1.5 border-b px-1.5">
      <fieldset
        className="inline-flex shrink-0 rounded-full border-0 bg-sunk p-0.5 ring-1 ring-border ring-inset"
        aria-label="Version"
      >
        {seg("base")}
        {seg("branch")}
      </fieldset>
      {/* The chip is the commit pill of the narrow window — its commit while older (amber). */}
      <CommitPicker className="min-w-0 flex-1 truncate px-2.5 text-left leading-6">
        {older ? short(older) : state.view?.branch} · {state.path}
      </CommitPicker>
      {/* A recording that is going shows its pill here, as the toolbar's does. */}
      <RecordPill />
      <LoginMenu />
      <CanvasMenu hash={hash}>
        <DecisionItems status={false} />
      </CanvasMenu>
    </div>
  );
}
