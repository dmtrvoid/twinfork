// The canvas's toolbar, 34 px: the version pill («Before · base / After · branch»; in
// Side by side — «Leader», an indicator), the mode icons (Overlay, Side by side, Stacked), mirroring, the address (the app, the path, the page's
// state), the zoom (Side by side only), Highlights, Reset DBs, Record, the login, «About environments» and the fold
// chevron (T). The words that the frames leave to the icons are their names and hints. Folded (T), the toolbar leaves
// the floating pill (`FloatingBar`): the versions, the path, «0/5» and the chevron. «Shortcuts ?» and the theme are at
// the sidebar's foot (shell/Sidebar.tsx), «Environment status» in the decision's «⋯» of the review panel; the narrow
// window's line (NarrowChrome.tsx) has its own «⋯» (CanvasMenuItems.tsx).
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Columns2,
  Info,
  Layers,
  Rows2,
  ScanSearch,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { capOf } from "../../../compare/keytable.js";
import type { PairView } from "../../../compare/view.js";
import { NOT_DRAWN_CHIP } from "../../../text/not-drawn-words.js";
import { FoldToggle } from "../shell/FoldToggle";
import { useAddressAsk } from "./address-ask";
import { toggleAutoLens, useAutoLens } from "./auto-lens";
import {
  ENVIRONMENTS_WIDTH,
  EnvironmentsInfo,
  IconTool,
  Leader,
  VersionSwitch,
} from "./chrome-parts";
import { type SplitAxis, splitLayout, useStageSize } from "./geometry";
import { LoginMenu } from "./LoginMenu";
import { type CompareState, type Scale, useCompare } from "./model";
import { FixTurnTag } from "./panel/FixTurn";
import { ResetDbsButton } from "./ResetDbs";
import { useCount, useReviewView } from "./review/state";
import { RecordButton } from "./scenarios/RecordButton";
import { splitAxis, useSplitAxis } from "./split-axis";

const SPECIAL_CHIP: Partial<Record<CompareState["diff"]["state"], string>> = {
  "new-page": "new page",
  rewritten: "rewritten",
  "login-failed": "login failed",
  "not-drawn": NOT_DRAWN_CHIP,
};

type View = "overlay" | SplitAxis;

/**
 * Overlay (one version on top of the other) or split: side by side, or stacked — base above the branch (split-axis.ts).
 * S switches Overlay and split, which keeps its layout.
 */
function ModeSwitch() {
  const { state, actions } = useCompare();
  const axis = useSplitAxis();
  const pick = (v: View) => {
    if (v !== "overlay") splitAxis.set(v);
    actions.setMode(v === "overlay" ? "overlay" : "split");
  };
  return (
    <ToggleGroup
      type="single"
      variant="pill"
      size="icon-20"
      value={state.mode === "split" ? axis : "overlay"}
      onValueChange={(v) => v && pick(v as View)}
      aria-label="View"
    >
      {(
        [
          ["overlay", "Overlay", Layers],
          ["side", "Side by side", Columns2],
          ["stacked", "Stacked", Rows2],
        ] as const
      ).map(([value, label, Icon]) => (
        <ToggleGroupItem key={value} value={value} aria-label={label} title={`${label} (S)`}>
          <Icon />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Split view: how much of the site fits a cell, with the width the site then sees. */
function ScaleMenu() {
  const { state, actions } = useCompare();
  const size = useStageSize();
  const axis = useSplitAxis();
  const { cellW } = splitLayout(size, "fit", axis);
  const options: Array<[Scale, string]> = [
    ["fit", "Fit"],
    [0.75, "75%"],
    [1, "100% · actual size"],
  ];
  const sees = (s: Scale) => Math.round(splitLayout(size, s, axis).width);
  const pct = (s: Scale) => Math.round(splitLayout(size, s, axis).k * 100);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="soft" size="22" aria-label="Zoom" className="shrink-0">
          {pct(state.scale)}%
          <span className="font-normal text-muted-foreground">· {sees(state.scale)} px</span>
          <ChevronDown className="size-3!" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {options.map(([s, label]) => (
          <DropdownMenuItem key={String(s)} onSelect={() => actions.setScale(s)}>
            <Check className={cn("size-3!", state.scale !== s && "invisible")} />
            {label}
            <span className="ml-auto font-mono text-caption text-muted-foreground">
              {s === "fit" ? `${pct(s)}% · ` : ""}
              {s === 1 ? Math.round(cellW) : sees(s)} px
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** ⇄ lit — actions are repeated in the other version; outline — they are not. M. */
function MirrorToggle() {
  const { state, actions } = useCompare();
  return (
    <IconTool
      label="Mirror actions"
      pressed={state.mirror}
      onClick={() => actions.toggleMirror()}
      hint={
        <div className="flex max-w-64 flex-col gap-1 leading-snug">
          <p className="font-medium">
            Mirroring {state.mirror ? "on" : "off"} <span className="font-mono opacity-60">M</span>
          </p>
          <p className="font-normal opacity-80">
            {state.mirror
              ? "Clicks, typing and scrolling in one version repeat in the other. What cannot be repeated (missing element, alike buttons) goes to “Versions diverged”."
              : "The action runs only in the version where you did it; the other only goes to the same URL."}
          </p>
        </div>
      }
    >
      <ArrowLeftRight />
    </IconTool>
  );
}

function Info_({ view }: { view: PairView }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="About environments"
          title="About environments"
          className="grid size-5.5 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Info className="size-3.25" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className={ENVIRONMENTS_WIDTH}>
        <EnvironmentsInfo view={view} />
      </PopoverContent>
    </Popover>
  );
}

/** The address of the page in both versions: editable, Enter opens it (as «Open» in the list). */
function PathField() {
  const { state, actions } = useCompare();
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A card asked for an address ending in an empty parameter — hold it, the cursor at its end, so the
  // person writes the value (address-ask.ts). Only an ask made after this field was drawn; each one once.
  const ask = useAddressAsk();
  const taken = useRef(ask?.n ?? 0);
  useEffect(() => {
    if (!ask || ask.n === taken.current) return;
    taken.current = ask.n;
    setDraft(ask.path);
    const el = input.current;
    if (!el) return;
    el.focus();
    // After the focus handler selected everything and the draft is in the field.
    requestAnimationFrame(() => el.setSelectionRange(ask.path.length, ask.path.length));
  }, [ask]);
  const ready = state.status === "ready";
  // The page's route and the fragment of its address (`#…`: a hash router's state), as one address.
  const shown = state.path + state.hash;
  const commit = () => {
    const path = (draft ?? shown).trim();
    setDraft(null);
    if (!ready || !path || path === shown) return;
    actions.open(path.startsWith("/") ? path : `/${path}`);
  };
  return (
    <input
      ref={input}
      aria-label="Page URL"
      spellCheck={false}
      disabled={!ready}
      title={shown}
      value={draft ?? shown}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
      className="h-full min-w-0 flex-1 truncate bg-transparent font-mono text-caption text-muted-foreground outline-none focus:text-foreground"
    />
  );
}

/** The pill of the address: the app, the path, and after it the page's state, quietly. */
function Address({ chip }: { chip?: string }) {
  const { state, actions } = useCompare();
  const { view } = state;
  return (
    <div className="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-sunk pr-2.5 pl-0.75 ring-1 ring-border ring-inset has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-1 has-[input:focus-visible]:outline-ring">
      {view && view.apps.length > 1 && (
        <Select value={state.app ?? view.apps[0]?.service} onValueChange={actions.setApp}>
          <SelectTrigger
            size="sm"
            aria-label="App"
            className="h-4.5 shrink-0 gap-0.75 data-[size=sm]:h-4.5 rounded-full border-0 bg-pane px-1.5 py-0 text-ui font-medium shadow-none ring-1 ring-border ring-inset dark:bg-pane dark:hover:bg-pane [&_svg]:size-3!"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="rounded-lg border-0 bg-pane shadow-lift">
            {view.apps.map((a) => (
              <SelectItem key={a.service} value={a.service} className="text-ui">
                {a.service}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <PathField />
      {chip && <span className="shrink-0 text-meta text-muted-foreground">{chip}</span>}
    </div>
  );
}

/** The path as the bar's own text: the folded toolbar keeps the address in view, not in a field. */
function PillPath() {
  const { state } = useCompare();
  return (
    <span className="max-w-60 truncate px-0.5 font-mono text-meta text-muted-foreground">
      {state.path}
    </span>
  );
}

/** «0/5»: what is accepted of what the review holds; nothing before the review is read. */
function PillCount() {
  const view = useReviewView();
  const { accepted, total } = useCount();
  if (!view) return null;
  return (
    <>
      <span className="h-3.5 w-px bg-border" aria-hidden />
      <span data-testid="toolbar-count" className="text-meta text-muted-foreground tabular-nums">
        {accepted}/{total}
      </span>
    </>
  );
}

/**
 * The folded toolbar (T): a floating pill of 32 over the top of the site — the
 * versions, the path, the count and the chevron that unfolds the toolbar. CanvasChrome puts it in the canvas.
 */
export function FloatingBar() {
  const { state } = useCompare();
  return (
    <div
      data-testid="floating-pill"
      className="absolute top-2 left-1/2 z-10 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full bg-pane px-1 text-ui whitespace-nowrap shadow-lift"
    >
      {state.mode === "split" ? <Leader /> : <VersionSwitch short />}
      <PillPath />
      <PillCount />
      <FoldToggle of="toolbar" />
    </div>
  );
}

export function Toolbar() {
  const { state, actions } = useCompare();
  const { view, diff } = state;
  const chip = state.status === "ready" ? SPECIAL_CHIP[diff.state] : undefined;

  return (
    <div
      data-testid="toolbar"
      className="flex h-8.5 shrink-0 items-center gap-1.5 border-b pr-1.25 pl-1.5"
    >
      {state.mode === "split" ? <Leader /> : <VersionSwitch />}
      <ModeSwitch />
      <MirrorToggle />
      <Address chip={chip} />
      {/* The fix round: the agent's turn is over — in Overlay here, from 1440 px (side by side it is over the frames: stage.tsx). */}
      {state.mode !== "split" && <FixTurnTag className="hidden min-[1440px]:inline-flex" />}
      {state.mode === "split" && <ScaleMenu />}
      <HighlightSwitch on={state.highlight} toggle={() => actions.toggleHighlight()} />
      <AutoLensToggle />
      <ResetDbsButton />
      <RecordButton compact className="size-5.5 rounded-md border-0 bg-transparent shadow-none" />
      <LoginMenu />
      {view && <Info_ view={view} />}
      <FoldToggle of="toolbar" />
    </div>
  );
}

/** The lens opening by itself on every item that has one (src/portal/app/compare/auto-lens.ts); no key of its own. */
function AutoLensToggle() {
  const on = useAutoLens();
  return (
    <IconTool
      label="Open the lens automatically"
      id="auto-lens-switch"
      pressed={on}
      onClick={toggleAutoLens}
    >
      <ScanSearch />
    </IconTool>
  );
}

/**
 * Highlights (H) — the clean view: off, nothing of Twinfork is drawn
 * over the site, the selected item's card included. Off, the icon is struck through and a chip beside it says so — in the
 * toolbar, not over the canvas: in Overlay the site starts right under the toolbar.
 */
function HighlightSwitch({ on, toggle }: { on: boolean; toggle: () => void }) {
  const key = capOf("toggle-highlight");
  return (
    <>
      <IconTool
        label="Highlights"
        keyHint={key}
        id="highlight-switch"
        pressed={on}
        onClick={toggle}
      >
        <span className="relative grid place-items-center">
          <Sparkles />
          {!on && (
            <span
              aria-hidden
              data-struck
              className="absolute h-px w-4 -rotate-45 rounded-full bg-current"
            />
          )}
        </span>
      </IconTool>
      {!on && (
        <span
          data-testid="highlights-off"
          className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-2 text-meta whitespace-nowrap text-muted-foreground"
        >
          Highlights off
          <Kbd variant="quiet">{key}</Kbd>
        </span>
      )}
    </>
  );
}
