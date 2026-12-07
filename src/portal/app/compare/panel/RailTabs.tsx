// The panel's tabs on the folded rail: «Decide»,
// «Comments», «All» as three icons with their counts under them, from round 2 «R2» in amber too; the
// one on sunk — the same tab, and the same counts, as the chips of the open panel (`Filter`). The rail lists what the tab lists, and the page frames it (`useHideOffTab`).
import { CircleDot, List, type LucideIcon, MessageSquare } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { ROUND_WORDS } from "../../../../text/round-words.js";
import type { ItemFilter } from "../review/state";
import { type FilterCounts, filterOptions } from "./filter-options";

const ICON: Record<string, LucideIcon> = { unseen: CircleDot, remarks: MessageSquare, all: List };

export function RailTabs({
  value,
  onChange,
  counts,
}: {
  value: ItemFilter;
  onChange: (f: ItemFilter) => void;
  counts: FilterCounts;
}) {
  return (
    <ToggleGroup
      type="single"
      orientation="vertical"
      value={value}
      onValueChange={(v) => v && onChange(v as ItemFilter)}
      aria-label="Show on the rail and the page"
      data-testid="rail-tabs"
      className="flex-col gap-0.5 rounded-lg p-0.5 ring-1 ring-border ring-inset"
    >
      {filterOptions(counts).map(([key, label, n]) => {
        const Icon = ICON[key] ?? List;
        const round = key === "round" && counts.round;
        return (
          <ToggleGroupItem
            key={key}
            value={key}
            aria-label={`${label} ${n}`}
            title={`${label} · ${n}`}
            data-testid={`rail-tab:${key}`}
            className={cn(
              "flex h-8 w-6.5 flex-col items-center justify-center gap-px rounded-md px-0 text-muted-foreground shadow-none hover:bg-muted hover:text-foreground data-[state=on]:bg-muted data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-border data-[state=on]:ring-inset",
              round &&
                "text-kind-changed hover:text-kind-changed data-[state=on]:text-kind-changed",
            )}
          >
            {round ? (
              <span className="text-caption leading-none font-bold">
                {ROUND_WORDS.rail(round.n)}
              </span>
            ) : (
              <Icon className="size-3.25" />
            )}
            <span className="text-caption leading-none font-semibold tabular-nums">{n}</span>
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
