// Whose a click in the site is, said over it: the one switch between the review's frames and the site in use, the line at the
// sites' foot — every change framed, or the site in use —, and the hint at a click on the site's own button.
import { MousePointer2, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { capOf } from "../../../compare/keytable.js";
import { holdCap, SITE_USE } from "../../../text/site-use-words.js";
import { SIDES } from "../../../types.js";
import { CHANGE_BAR } from "./ChangeBar";
import { cardAt } from "./card-place";
import { GAP, type ViewLayout, visibleBox } from "./geometry";
import { useEscCloses } from "./hooks";
import { type CompareState, useCompare } from "./model";
import { closeSiteHint, takeSite, useSiteHint } from "./site-hint";

const HOLD = holdCap(navigator.platform);

/** There is a choice to make: clicks are Twinfork's now, or the person took the site. */
export const hasSiteUse = (s: Pick<CompareState, "clicks" | "highlight">): boolean =>
  s.clicks !== null || !s.highlight;

/** «Use the site», and in its place «Back to changes» while the site is in use. */
export function SiteSwitch({ short = false, className }: { short?: boolean; className?: string }) {
  const { state, actions } = useCompare();
  const hinted = useSiteHint() !== null;
  const using = !state.highlight;
  const name = using ? SITE_USE.back : SITE_USE.use;
  const toggle = () => (using ? actions.toggleHighlight() : takeSite(actions));
  return (
    <button
      type="button"
      id="site-switch"
      data-using={using || undefined}
      aria-label={short ? name : undefined}
      title={short ? name : undefined}
      aria-keyshortcuts={capOf("toggle-highlight")}
      onClick={toggle}
      className={cn(
        "pointer-events-auto inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-meta font-medium whitespace-nowrap",
        using
          ? "bg-foreground text-background"
          : "bg-background text-foreground ring-1 ring-border hover:bg-muted",
        hinted && "ring-2 ring-foreground",
        className,
      )}
    >
      {using ? <Square className="size-3" /> : <MousePointer2 className="size-3" />}
      {/* In a crowded toolbar the word gives its place to the address, as the tools' words do. */}
      <span className="@max-[979px]:group-data-crowded/toolbar:hidden">{name}</span>
      {!short && !using && (
        <span className="font-normal text-muted-foreground">{SITE_USE.orHold}</span>
      )}
      {!short && (
        <Kbd className={cn("h-4 min-w-4", using && "bg-background/20 text-background")}>
          {using ? "Esc" : HOLD}
        </Kbd>
      )}
    </button>
  );
}

/** The line at the sites' foot; with the strip of code there — over their top. */
export function SiteUseBar({ lift, top }: { lift: boolean; top: boolean }) {
  const { state, actions } = useCompare();
  const { overview, highlight, mirror, mode } = state;
  const on = !!overview || !highlight;
  useEscCloses("page", on, () => {
    closeSiteHint();
    actions.oneChange();
  });
  if (!on) return null;
  return (
    <div
      role="status"
      data-testid="site-use"
      className="dark pointer-events-none absolute left-1/2 z-20 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-3 rounded-full bg-background px-4 py-1.5 text-ui whitespace-nowrap text-foreground shadow-lift"
      style={top ? { top: 32 } : { bottom: GAP + 4 + (lift ? CHANGE_BAR : 0) }}
    >
      <b className="truncate font-semibold">
        {overview ? SITE_USE.all(overview.count) : SITE_USE.now(mirror)}
      </b>
      {!!overview?.count && <span className="truncate text-muted-foreground">{SITE_USE.pick}</span>}
      {/* Side by side the way back from the site is the switch over it. */}
      {(overview || mode !== "split") && (
        <button
          type="button"
          onClick={() => actions.oneChange()}
          className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 border-l pl-3 hover:underline"
        >
          <Kbd>Esc</Kbd> {SITE_USE.backTo(overview?.back ?? null)}
        </button>
      )}
    </div>
  );
}

/** By the place of the click: hold the key, or switch. */
export function SiteHint({ layout }: { layout: ViewLayout }) {
  const hint = useSiteHint();
  const { state, actions } = useCompare();
  const { mode } = state;
  const own = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = own.current;
    if (el && (el.offsetWidth !== size?.width || el.offsetHeight !== size.height))
      setSize({ width: el.offsetWidth, height: el.offsetHeight });
  });
  // A press anywhere in the portal but on the hint puts it away; one in a site is heard by the controller.
  const open = hint !== null;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!own.current?.contains(e.target as Node)) closeSiteHint();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [open]);
  if (!hint) return null;
  const cell = mode === "split" && SIDES.indexOf(hint.side) === 1 ? 1 : 0;
  const frame = layout.frames[cell];
  const at = {
    left: frame.left + hint.at.x * layout.k,
    top: frame.top + hint.at.y * layout.k,
    width: 0,
    height: 12,
  };
  const place = cardAt(at, visibleBox(layout, cell), size ?? { width: 0, height: 0 });
  return (
    <div
      ref={own}
      role="status"
      data-testid="site-hint"
      className="dark absolute z-30 flex w-max flex-col gap-1.5 rounded-lg bg-background px-3 py-2.5 text-ui text-foreground shadow-lift"
      style={{
        left: Math.round(place.left),
        top: Math.round(place.top),
        visibility: size ? undefined : "hidden",
      }}
    >
      <p className="text-muted-foreground">{SITE_USE.hint.ask}</p>
      <p className="flex items-center gap-1.5">
        <b className="inline-flex items-center gap-1.5 font-semibold">
          {SITE_USE.hint.hold} <Kbd className="bg-foreground text-background">{HOLD}</Kbd>{" "}
          {SITE_USE.hint.click}
        </b>
        <span className="text-muted-foreground">{SITE_USE.hint.or}</span>
        <button
          type="button"
          onClick={() => takeSite(actions)}
          className="inline-flex h-6 items-center gap-1.5 rounded-full bg-muted px-2.5 font-medium hover:bg-accent"
        >
          <MousePointer2 className="size-3" />
          {SITE_USE.use}
        </button>
      </p>
    </div>
  );
}
