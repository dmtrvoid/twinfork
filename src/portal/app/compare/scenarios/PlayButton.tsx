// «▷ Play» of the canvas toolbar, beside «Record»: every scenario of the branch one after another, as «Play all» of the section
// «Scenarios» (ScenariosPanel.tsx), whatever panel is on screen. While a scenario plays it is «■ Stop», as that section's head.
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { SCENARIO_WORDS } from "../../../../text/scenario-words.js";
import { OFF_SAYS_WHY, TOOL_WITH_WORD, TOOL_WORD, WORD_YIELDS } from "../chrome-parts";
import { useCompare } from "../model";
import { useRunAll } from "./runs";

export function PlayButton({ className }: { className?: string }) {
  const { state, actions } = useCompare();
  const all = useRunAll();
  const none = !all.running && all.count === 0;
  const name = all.running ? SCENARIO_WORDS.stopName : SCENARIO_WORDS.playName;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-22"
          disabled={none || state.status !== "ready"}
          title={none ? SCENARIO_WORDS.none : undefined}
          aria-label={name}
          onClick={() => (all.running ? actions.stopRun() : void all.start())}
          className={cn(OFF_SAYS_WHY, className, TOOL_WITH_WORD)}
        >
          {all.running ? (
            <Square className="size-2.5 fill-current" />
          ) : (
            <Play className="size-2.5" />
          )}
          <span className={cn(TOOL_WORD, WORD_YIELDS)}>
            {all.running ? SCENARIO_WORDS.stop : SCENARIO_WORDS.play}
          </span>
        </Button>
      </TooltipTrigger>
      {!none && <TooltipContent>{name}</TooltipContent>}
    </Tooltip>
  );
}
