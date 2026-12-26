// The canvas's toolbar, 34 px: the version pill («Before · base / After · branch»; in
// Side by side — «Leader», an indicator), the mode icons (Overlay, Side by side, Stacked), mirroring, the address (the app, the path, the page's
// state, ↻ «Reload both» before it), the site's window (the device button), the zoom «− N % + · Fit», Highlights, Reset DBs, Play, Record, the login, «⋯» (the lens that opens by itself,
// «About environments») and the fold chevron (T). The words that the frames leave to the icons are their names and hints. Folded (T), the toolbar leaves
// the floating pill (`FloatingBar`): the versions, the path, «0/5» and the chevron. «Shortcuts ?» and the theme are at
// the sidebar's foot (shell/Sidebar.tsx), «Environment status» in the decision's «⋯» of the review panel; the narrow
// window's line (NarrowChrome.tsx) has its own «⋯» (CanvasMenuItems.tsx).
import {
  ArrowLeftRight,
  Check,
  Columns2,
  Layers,
  Minus,
  MoreHorizontal,
  Plus,
  RotateCw,
  Rows2,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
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
import { ZOOM_WORDS } from "../../../text/zoom-words.js";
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
import { DeviceMenu } from "./DeviceMenu";
import { type SplitAxis, ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS } from "./geometry";
import { LoginMenu } from "./LoginMenu";
import { type CompareState, useCompare } from "./model";
import { NothingChangedTag } from "./NothingChanged";
import { FixTurnTag } from "./panel/FixTurn";
import { ResetDbsButton, useHasDbs } from "./ResetDbs";
import { useCount, useReviewView } from "./review/state";
import { PlayButton } from "./scenarios/PlayButton";
import { RecordButton } from "./scenarios/RecordButton";
import { splitAxis, useSplitAxis } from "./split-axis";
import { useViewLayout, useViewZoom, viewZoom } from "./view-zoom";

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

/** A crowded narrow toolbar keeps the address: − and + leave (the percent's menu, ⌘ + / ⌘ − and the pinch stay). */
const CROWDED_HIDES = "@max-[979px]:group-data-crowded/toolbar:hidden";

/**
 * The view's zoom (2026-12-08, variant A): «− N % +» and «Fit», in both views and on a device. It never changes the window the
 * site sees (the device button says that). The percent opens the steps; ⌘ + / ⌘ − / ⌘ 0, a pinch and space + drag do the
 * same from the canvas and the site (ZoomParts.tsx).
 */
function ZoomControl() {
  const l = useViewLayout();
  const { zoom } = useViewZoom();
  const pct = (k: number) => `${Math.round(k * 100)}%`;
  return (
    <fieldset
      aria-label={ZOOM_WORDS.group}
      title={ZOOM_WORDS.hint}
      data-testid="zoom"
      className="m-0 flex h-5.5 min-w-0 shrink-0 items-center rounded-md border-0 bg-sunk p-0 ring-1 ring-border ring-inset"
    >
      <Button
        variant="ghost"
        size="icon-22"
        aria-label={ZOOM_WORDS.out}
        disabled={l.k <= ZOOM_MIN + 0.001}
        onClick={() => viewZoom.step(l, -1)}
        className={cn("text-muted-foreground", CROWDED_HIDES)}
      >
        <Minus />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Zoom steps"
            data-testid="zoom-pct"
            className="h-5.5 min-w-10 rounded-md px-0.5 text-center text-caption font-medium tabular-nums outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            {pct(l.k)}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-40">
          <DropdownMenuItem onSelect={() => viewZoom.fit()}>
            <Check className={cn("size-3!", zoom !== "fit" && "invisible")} />
            {ZOOM_WORDS.fit}
            <span className="ml-auto font-mono text-caption text-muted-foreground">
              {pct(l.fit)}
            </span>
          </DropdownMenuItem>
          {ZOOM_STEPS.map((k) => (
            <DropdownMenuItem key={k} onSelect={() => viewZoom.to(l, k)}>
              <Check
                className={cn(
                  "size-3!",
                  (zoom === "fit" || Math.abs(zoom - k) > 0.001) && "invisible",
                )}
              />
              {pct(k)}
              {k === 1 && (
                <span className="ml-auto text-caption text-muted-foreground">actual size</span>
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="icon-22"
        aria-label={ZOOM_WORDS.in}
        disabled={l.k >= ZOOM_MAX - 0.001}
        onClick={() => viewZoom.step(l, 1)}
        className={cn("text-muted-foreground", CROWDED_HIDES)}
      >
        <Plus />
      </Button>
      {/* «Fit» is in the percent's menu too (and ⌘ 0): its own button where the toolbar has the room. */}
      <span className="hidden h-3.5 w-px bg-border @min-[1000px]:block" aria-hidden />
      <Button
        variant="ghost"
        size="22"
        aria-pressed={zoom === "fit"}
        onClick={() => viewZoom.fit()}
        className={cn(
          "px-1.5 text-caption",
          zoom === "fit" ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {ZOOM_WORDS.fit}
      </Button>
    </fieldset>
  );
}

/** ↻ left of the address: both versions loaded anew where they are now (`reloadFrames`), as a browser's own button. */
function ReloadBoth() {
  const { state, actions } = useCompare();
  return (
    <IconTool
      label={ZOOM_WORDS.reload}
      hint={ZOOM_WORDS.reloadHint}
      disabled={state.status !== "ready"}
      onClick={() => actions.reloadFrames()}
      data-testid="reload-both"
    >
      <RotateCw />
    </IconTool>
  );
}

/** ⇄ lit — actions are repeated in the other version; outline — they are not. M. */
function MirrorToggle() {
  const { state, actions } = useCompare();
  return (
    <IconTool
      label="Mirror clicks"
      word="Mirror clicks"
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

/** «⋯»: what is not pressed every review — the lens that opens by itself, «About environments» (its popover hangs here). */
function MoreTools({ view }: { view: PairView | null }) {
  const auto = useAutoLens();
  const [environments, setEnvironments] = useState(false);
  // The closing menu gives the focus back to its button: the popover opens after that, else it would be dismissed at once.
  const asked = useRef(false);
  return (
    <Popover open={environments} onOpenChange={setEnvironments}>
      <PopoverAnchor asChild>
        <span className="inline-flex shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-22"
                aria-label="More tools"
                title="More tools"
                className="text-muted-foreground"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-72"
              onCloseAutoFocus={(e) => {
                if (!asked.current) return;
                e.preventDefault();
                asked.current = false;
                setEnvironments(true);
              }}
            >
              <DropdownMenuCheckboxItem
                id="auto-lens-switch"
                checked={auto}
                onCheckedChange={toggleAutoLens}
              >
                <MoreItem
                  name="Open the lens automatically"
                  says="On every element with a change; a small one ×4"
                />
              </DropdownMenuCheckboxItem>
              {view && (
                <DropdownMenuItem
                  inset
                  onSelect={() => {
                    asked.current = true;
                  }}
                >
                  <MoreItem
                    name="About environments"
                    says="The commits, databases and ports of both versions"
                  />
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </PopoverAnchor>
      {view && (
        <PopoverContent align="end" className={ENVIRONMENTS_WIDTH}>
          <EnvironmentsInfo view={view} />
        </PopoverContent>
      )}
    </Popover>
  );
}

/** A line of «⋯»: its name and what it is for. */
const MoreItem = ({ name, says }: { name: string; says: string }) => (
  <span className="flex flex-col">
    {name}
    <span className="text-meta text-muted-foreground">{says}</span>
  </span>
);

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
    <div className="flex h-6 min-w-24 flex-1 items-center gap-1.5 rounded-full bg-sunk pr-2.5 pl-0.75 ring-1 ring-border ring-inset has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-1 has-[input:focus-visible]:outline-ring">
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

/** «Play» and «Record» side by side, of one look. */
const SCENARIO_TOOL = "h-5.5 rounded-md border-0 bg-transparent shadow-none";

export function Toolbar() {
  const { state, actions } = useCompare();
  const { view, diff } = state;
  // A screen only the branch has, at an address base has too: nothing of base's is rewritten there.
  const fresh = diff.state === "rewritten" && state.lone === "branch";
  const chip =
    state.status !== "ready" ? undefined : fresh ? "new screen" : SPECIAL_CHIP[diff.state];
  // The databases' reset and the choice of an app stand here too: «Highlights» leaves its word to the address.
  const hasDbs = useHasDbs();
  const crowded = hasDbs || (view?.apps.length ?? 0) > 1;

  return (
    <div
      data-testid="toolbar"
      data-crowded={crowded || undefined}
      className="group/toolbar @container flex h-8.5 shrink-0 items-center gap-1.5 border-b pr-1.25 pl-1.5"
    >
      {state.mode === "split" ? (
        <Leader />
      ) : (
        <>
          <VersionSwitch />
          {/* One version over the other: the versions are named here, not on a line over the site. */}
          <NothingChangedTag className="h-5 shrink-0" />
        </>
      )}
      <ModeSwitch />
      <MirrorToggle />
      <DeviceMenu />
      <ReloadBoth />
      <Address chip={chip} />
      {/* The fix round: the agent's turn is over — in Overlay here, from 1440 px (side by side it is over the frames: stage.tsx). */}
      {state.mode !== "split" && (
        // …and gives its place to a crowded toolbar's address, as the tools' words do.
        <FixTurnTag className="hidden min-[1440px]:inline-flex @max-[979px]:group-data-crowded/toolbar:hidden" />
      )}
      <ZoomControl />
      <HighlightSwitch on={state.highlight} toggle={() => actions.toggleHighlight()} />
      <ResetDbsButton />
      <PlayButton className={SCENARIO_TOOL} />
      <RecordButton word className={SCENARIO_TOOL} />
      <LoginMenu />
      <MoreTools view={view} />
      <FoldToggle of="toolbar" />
    </div>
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
        word="Highlights"
        wordYields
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
