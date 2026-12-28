// «↺ Reset DBs» in the toolbar, before «Play» and «Record» (an icon). The menu lists the
// points both versions hold — «after seeds» (auto) and the person's own, with their time; a click resets BOTH
// databases at once, no second question; «+ Save point now…» names a new one. The answer is one line at the bottom
// of the screen. Hidden when the project has no database. A narrow window has the same menu from its «⋯»
// (`ResetDbsAnchored`, CanvasMenuItems.tsx): the item opens this menu under the line's button.
import { Loader2, RotateCcw, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  POINT_NAME_MAX,
  POINTS_WORDS,
  resetDone,
  resetFailed,
  savedDone,
  saveFailed,
} from "../../../text/points-words.js";
import { type DbPoint, SIDES, wholePoints } from "../../../types.js";
import { IconTool } from "./chrome-parts";
import { useCompare } from "./model";

/** How long a line that says «done» stays; one that says «failed» stays until closed. */
const DONE_MS = 8_000;

/** When the point was made: the later of its two copies, «12:04». */
const timeOf = (p: DbPoint) =>
  new Date(Math.max(...SIDES.map((s) => p.sides[s]?.at ?? 0))).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

type Said = { text: string; failed: boolean };

/** Whether the project has a database to reset: the button and the «⋯» item are there only then. */
export function useHasDbs(): boolean {
  const { state } = useCompare();
  return !!state.view?.sides.base.db;
}

/** What a reset or a save does, and what it has said: shared by the toolbar's button and the narrow window's menu. */
function useResetDbs(close: () => void) {
  const { state, actions } = useCompare();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"reset" | "save" | null>(null);
  const [said, setSaid] = useState<Said | null>(null);

  useEffect(() => {
    if (!said || said.failed) return;
    const t = setTimeout(() => setSaid(null), DONE_MS);
    return () => clearTimeout(t);
  }, [said]);

  const points = state.pair ? wholePoints(state.pair).filter((p) => !p.guest) : [];

  const act = async (kind: "reset" | "save", run: () => Promise<Said>) => {
    close();
    setNaming(false);
    setSaid(null);
    setBusy(kind);
    try {
      setSaid(await run());
    } catch (e) {
      const error = (e as Error).message;
      setSaid({ text: kind === "reset" ? resetFailed(error) : saveFailed(error), failed: true });
    } finally {
      setBusy(null);
    }
  };
  const reset = (p: DbPoint) =>
    act("reset", async () => ({
      text: resetDone((await actions.resetTo(p.id)).name),
      failed: false,
    }));
  const save = () =>
    act("save", async () => ({
      text: savedDone((await actions.savePoint(name.trim() || undefined)).name),
      failed: false,
    }));
  return { points, busy, said, setSaid, naming, setNaming, name, setName, reset, save };
}

type Api = ReturnType<typeof useResetDbs>;

/** The menu of the points: the heading, a row per point, «+ Save point now…» that turns into the name field. */
function PointsMenu({ r, align }: { r: Api; align: "end" | "center" }) {
  return (
    <PopoverContent align={align} className="w-78.5 p-1.5" data-points-menu>
      <div className="px-2.5 pt-1.5 pb-1 text-meta text-muted-foreground">
        {POINTS_WORDS.heading}
      </div>
      {r.points.length === 0 && (
        <div className="px-2.5 py-1.5 text-ui text-muted-foreground">{POINTS_WORDS.none}</div>
      )}
      {r.points.map((p) => (
        <button
          key={p.id}
          type="button"
          data-point={p.id}
          onClick={() => void r.reset(p)}
          className="flex h-6.5 w-full items-center gap-2 rounded-sm px-2.5 text-left text-ui outline-none hover:bg-muted focus-visible:bg-muted"
        >
          <b className="min-w-0 truncate font-medium">{p.name}</b>
          <span className="shrink-0 rounded-sm bg-sunk px-1.5 text-caption text-muted-foreground ring-1 ring-border ring-inset">
            {p.auto ? POINTS_WORDS.auto : POINTS_WORDS.manual}
          </span>
          <span className="ml-auto shrink-0 font-mono text-caption text-muted-foreground">
            {timeOf(p)}
          </span>
        </button>
      ))}
      <hr className="my-1 border-0 border-t" />
      {r.naming ? (
        <form
          className="flex items-center gap-1.5 px-1 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            void r.save();
          }}
        >
          <input
            // biome-ignore lint/a11y/noAutofocus: the person just asked to name the point
            autoFocus
            value={r.name}
            maxLength={POINT_NAME_MAX}
            onChange={(e) => r.setName(e.target.value)}
            placeholder={POINTS_WORDS.namePlaceholder}
            aria-label={POINTS_WORDS.namePlaceholder}
            className="h-6 min-w-0 flex-1 rounded-md bg-sunk px-2 text-ui ring-1 ring-border outline-none ring-inset focus:ring-ring"
          />
          <Button type="submit" variant="soft" size="24">
            {POINTS_WORDS.save}
          </Button>
        </form>
      ) : (
        <button
          type="button"
          data-save-point
          onClick={() => {
            r.setName("");
            r.setNaming(true);
          }}
          className="flex h-6.5 w-full items-center rounded-sm px-2.5 text-left text-ui font-medium outline-none hover:bg-muted focus-visible:bg-muted"
        >
          {POINTS_WORDS.saveNow}
        </button>
      )}
    </PopoverContent>
  );
}

/** The answer, one line at the bottom of the screen: a tick, or red until it is closed. */
function SaidLine({ r }: { r: Api }) {
  const said = r.said;
  if (!said) return null;
  return (
    <div
      role="status"
      data-points-said={said.failed ? "failed" : "done"}
      className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-start gap-2 rounded-lg bg-pane px-3 py-2 text-ui text-foreground shadow-lift"
    >
      {!said.failed && <span className="font-medium text-kind-added">✓</span>}
      <span className={cn(said.failed && "font-medium text-danger")}>{said.text}</span>
      <button
        type="button"
        aria-label={POINTS_WORDS.close}
        onClick={() => r.setSaid(null)}
        className="-mr-1 grid size-4.5 shrink-0 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
      >
        <X className="size-3" />
      </button>
    </div>
  );
}

/** «↺» in the toolbar: while a reset or a save runs it is grey with a spinner and the hint says what is going on. */
export function ResetDbsButton() {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const r = useResetDbs(() => setOpen(false));
  if (!state.view?.sides.base.db) return null;
  return (
    <>
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) r.setNaming(false);
        }}
      >
        <PopoverTrigger asChild>
          <IconTool
            label={POINTS_WORDS.button}
            hint={
              r.busy === "reset"
                ? POINTS_WORDS.busy
                : r.busy === "save"
                  ? POINTS_WORDS.saving
                  : POINTS_WORDS.heading
            }
            disabled={state.status !== "ready" || r.busy !== null}
          >
            {r.busy ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          </IconTool>
        </PopoverTrigger>
        <PointsMenu r={r} align="end" />
      </Popover>
      <SaidLine r={r} />
    </>
  );
}

/**
 * The same menu for the narrow window's «⋯»: `anchor` is the line's button (the menu opens under it), `open` is set
 * by the «Reset DBs» item of CanvasMenuItems.
 */
export function ResetDbsAnchored({
  open,
  onOpenChange,
  anchor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: ReactNode;
}) {
  const hasDbs = useHasDbs();
  const r = useResetDbs(() => onOpenChange(false));
  return (
    <>
      <Popover
        open={open && hasDbs}
        onOpenChange={(o) => {
          onOpenChange(o);
          if (!o) r.setNaming(false);
        }}
      >
        <PopoverAnchor asChild>{anchor}</PopoverAnchor>
        <PointsMenu r={r} align="end" />
      </Popover>
      <SaidLine r={r} />
    </>
  );
}
