// The lens's switch of the element's states: «Now» — as
// it is on the page; the item's own state (a dot: the versions differ in it), which the lens opens on; «All states ▾» —
// every kind of state by group, those the element has rules for chosen like the rest, with «differs» / «same in both»,
// the others grey, «no rule here». Top left in the lens's head, under its title: the lens fits its element, so the switch
// stands near it. Choosing tells the session (`chooseLensState`); the agents put the state's look on the element — the
// page itself is never repainted. No state rule in either version — no switch.
// On an item only a state shows, «Now» is the page: the session
// closes the lens (`chooseLensState`) — the page as it is, the item still selected — and the item's card has the same switch (`CardStates`), whose
// state opens the lens on it again (over a small element the lens's canvas is the page magnified, grey: not the page).
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { LensStateOption } from "../../../compare/state-variants.js";
import { LENS_WORDS } from "../../../text/lens-words.js";
import { openLens } from "./lens-view";
import { useCompare } from "./model";

const W = LENS_WORDS.states;
const NOW = "now";

/** The options by their group, in the order «All states» lists them. */
function grouped(options: readonly LensStateOption[]): [string, LensStateOption[]][] {
  const out = new Map<string, LensStateOption[]>();
  for (const o of options) {
    const list = out.get(o.group);
    if (list) list.push(o);
    else out.set(o.group, [o]);
  }
  return [...out];
}

export function LensStates() {
  const { state, actions } = useCompare();
  const options = state.lensStates;
  if (!options.some((o) => o.has)) return null;
  const own = options.find((o) => o.own) ?? null;
  const chosen = state.lensState;
  const other = chosen && chosen !== own?.key ? options.find((o) => o.key === chosen) : null;
  const value = chosen === null ? NOW : chosen === own?.key ? own.key : "";
  // On an item only a state shows the session takes «Now» for the page: the lens closes.
  const pick = (v: string) => actions.chooseLensState(v === NOW ? null : v);
  const shown = chosenWords(options, chosen);
  return (
    <div data-testid="lens-states" className="flex shrink-0 items-center gap-1">
      <ToggleGroup
        type="single"
        variant="pill"
        size="20"
        aria-label={W.label}
        value={value}
        onValueChange={(v) => v && pick(v)}
      >
        <ToggleGroupItem value={NOW}>{W.now}</ToggleGroupItem>
        {own && (
          <ToggleGroupItem value={own.key}>
            {own.words}
            {own.differs && (
              <span
                aria-hidden
                className="ml-1 inline-block size-1.5 rounded-full bg-kind-changed"
              />
            )}
          </ToggleGroupItem>
        )}
      </ToggleGroup>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid="lens-states-all"
            className={cn(
              "inline-flex h-5 items-center gap-0.5 rounded-full px-2 text-meta hover:bg-muted",
              other
                ? "bg-foreground font-medium text-background hover:bg-foreground"
                : "text-muted-foreground",
            )}
          >
            {other ? other.words : W.all}
            <ChevronDown className="size-3!" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-96 w-80 overflow-y-auto">
          <DropdownMenuRadioGroup value={chosen ?? NOW} onValueChange={pick}>
            {grouped(options.filter((o) => !o.own)).map(([group, items]) => (
              <div key={group}>
                <DropdownMenuLabel className="text-caption text-muted-foreground uppercase">
                  {group}
                </DropdownMenuLabel>
                {items.map((o) => (
                  <DropdownMenuRadioItem
                    key={o.key}
                    value={o.key}
                    disabled={!o.has}
                    className="justify-between gap-3 text-ui"
                  >
                    <span>{o.words}</span>
                    <span
                      className={cn(
                        "text-meta",
                        !o.has
                          ? "text-muted-foreground/60"
                          : o.differs
                            ? "font-semibold text-kind-changed"
                            : "text-muted-foreground",
                      )}
                    >
                      {!o.has ? W.none : o.differs ? W.differs : W.same}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </div>
            ))}
          </DropdownMenuRadioGroup>
          <p className="mt-1 border-t px-2 pt-2 pb-1 text-meta text-muted-foreground">{W.hint}</p>
        </DropdownMenuContent>
      </DropdownMenu>
      {shown && (
        <span
          data-testid="lens-states-shown"
          className="shrink-0 text-meta font-medium text-foreground"
        >
          {W.shown(shown)}
        </span>
      )}
    </div>
  );
}

/** The state shown, in words as a crop's tag says it («when enabled»); «Now» — null. */
export function chosenWords(
  options: readonly LensStateOption[],
  chosen: string | null,
): string | null {
  const o = chosen === null ? null : options.find((x) => x.key === chosen);
  return o ? o.words.charAt(0).toLowerCase() + o.words.slice(1) : null;
}

/**
 * The item card's switch of an item only a state shows: «Now» — the page as it is (the lens closed), its state — the lens
 * open on it. `words` — the state as `SessionState.inState` says it («as when enabled»).
 */
export function CardStates({ uid, words }: { uid: string; words: string }) {
  const { state, actions } = useCompare();
  const open = state.lens === uid;
  const own = words.replace(/^as /, "");
  return (
    <ToggleGroup
      data-testid="card-states"
      type="single"
      variant="pill"
      size="20"
      aria-label={W.label}
      value={open ? "state" : NOW}
      onValueChange={(v) => {
        if (!v) return;
        if (v === NOW) actions.chooseLensState(null);
        else openLens(actions, uid);
      }}
      onClick={(e) => e.stopPropagation()}
      className="mt-1"
    >
      <ToggleGroupItem value={NOW}>{W.now}</ToggleGroupItem>
      <ToggleGroupItem value="state">
        {own.charAt(0).toUpperCase() + own.slice(1)}
        <span aria-hidden className="ml-1 inline-block size-1.5 rounded-full bg-kind-changed" />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
