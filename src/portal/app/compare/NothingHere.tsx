// The plate «Nothing changed on this page» in the middle of the canvas, the sites dimmed under it. When it stands and what it holds — `nothing-here.ts`; its
// buttons do what the panel's rows do (the routes' «Open», the toolbar's record, the file card's accept), only where the
// person looks. Esc or × closes it for this page. A `<section>`, not a dialog: the screen's keys stay the screen's
// (a `role="dialog"` takes J / K and Z of the screen from a focused button inside it).
import { X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { NOTHING_HERE } from "../../../text/nothing-here-words.js";
import { folds, sectionKey } from "../shell/folds";
import { useEscOrSiteClick } from "./dismiss-keys";
import { useCompare } from "./model";
import { nothingHere } from "./nothing-here";
import { OFF_PAGE } from "./panel/OffPage";
import { offPageGroups } from "./panel/off-page-files";
import { useRefactoring } from "./panel/Refactoring";
import { POINTED } from "./review/pointed";
import { unseenFiles, useReviewView, useUnviewedRoutes } from "./review/state";
import { toggleRecording } from "./scenarios/runs";

/** The plate's reading of the screen. */
function usePlate() {
  const { state } = useCompare();
  const view = useReviewView();
  const section = useRefactoring();
  const unviewed = useUnviewedRoutes();
  const files = state.branchmap?.files;
  const groups = useMemo(
    () =>
      offPageGroups(
        unseenFiles(files ?? [], view),
        view,
        new Set(section?.api.map((i) => i.id) ?? []),
      ),
    [files, view, section],
  );
  // Cheap until the page is compared with nothing on it: its first tests leave at once.
  return nothingHere(state, { groups, unviewed, links: state.links });
}

/** How long the file's card stays ringed once the plate led to it. */
const POINT_MS = 2000;

/**
 * The file's card in the panel: the panel unfolded, «Off the page» open, the card in view and ringed for a moment. The focus
 * stays where it is: no script puts it on a decision control (frame-decision.test.ts) — the accept is the person's click.
 */
function showCard(path: string, open: () => void) {
  open();
  folds.set(sectionKey(OFF_PAGE), false);
  requestAnimationFrame(() => {
    const card = document.querySelector<HTMLElement>(`[data-testid="file:${CSS.escape(path)}"]`);
    if (!card) return;
    card.scrollIntoView({ block: "center" });
    // The panel's own look of «pointed at, the focus not moved».
    const look = POINTED.split(" ");
    card.dataset.led = "";
    card.classList.add(...look);
    setTimeout(() => {
      delete card.dataset.led;
      card.classList.remove(...look);
    }, POINT_MS);
  });
}

export function NothingHere() {
  const { state, actions } = useCompare();
  const plate = usePlate();
  const [closed, setClosed] = useState<readonly string[]>([]);
  // A recording started — by the plate's button or R: the person is taking the way; the plate of the page they started
  // from does not come back when it ends (it stood over the dialog that saves the scenario).
  const from = useRef<string | null>(null);
  if (plate) from.current = plate.path;
  const recording = state.recording !== null;
  useEffect(() => {
    const at = from.current;
    if (recording && at) setClosed((c) => (c.includes(at) ? c : [...c, at]));
  }, [recording]);
  const shown = !!plate && !closed.includes(plate.path);
  const path = plate?.path ?? "";
  const close = useCallback(() => setClosed((c) => (c.includes(path) ? c : [...c, path])), [path]);
  // Esc or a click in a site closes it: the person went to the page.
  useEscOrSiteClick(shown, close);
  if (!plate || !shown) return null;
  const { file, pages } = plate;
  const said = file
    ? NOTHING_HERE[file.why === "after-action" ? "afterAction" : "elsewhere"]
    : null;
  const way = file?.why === "after-action" ? NOTHING_HERE.looked : NOTHING_HERE.blind;
  // Behind an action the way is the person's own: recording it is the first thing. A page elsewhere is opened first.
  const recordFirst = file?.why === "after-action" || !pages.length;
  const record = (
    <Button
      key="record"
      size="lg"
      variant={recordFirst ? "pri" : "soft"}
      data-testid="nothing-here-record"
      onClick={() => toggleRecording(actions, false)}
    >
      <span aria-hidden className="size-2.5 rounded-full bg-danger" />
      {NOTHING_HERE.record}
    </Button>
  );
  const opens = pages.map((p, i) => (
    <Button
      key={p}
      size="lg"
      variant={!recordFirst && i === 0 ? "pri" : "soft"}
      className="max-w-72"
      title={p}
      data-testid={`nothing-here-open:${p}`}
      onClick={() => actions.open(p)}
    >
      <span className="truncate">{i === 0 ? NOTHING_HERE.open(p) : p}</span>
    </Button>
  ));
  return (
    <div
      data-testid="nothing-here"
      data-path={plate.path}
      data-file={file?.path}
      // The sites dimmed, not walled off: a click outside the plate reaches the page.
      className="pointer-events-none absolute inset-0 z-15 flex items-center justify-center bg-background/60 p-6"
    >
      <section
        aria-label={NOTHING_HERE.title}
        className="pointer-events-auto relative w-full max-w-190 rounded-xl bg-popover px-8 pt-7 pb-6 text-popover-foreground shadow-2xl ring-1 ring-border"
      >
        <button
          type="button"
          aria-label={NOTHING_HERE.close}
          title={NOTHING_HERE.close}
          data-testid="nothing-here-close"
          onClick={close}
          className="absolute top-3 right-3 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
        <h2 className="m-0 text-2xl font-semibold tracking-tight">{NOTHING_HERE.title}</h2>
        <p className="mt-2.5 mb-0 text-base leading-relaxed text-muted-foreground">
          {said && file ? (
            <>
              {said.lead} <code className="font-mono text-foreground">{file.path}</code> {said.tail}
            </>
          ) : (
            NOTHING_HERE.routes(plate.routes)
          )}
          {plate.more > 0 && NOTHING_HERE.more(plate.more)}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          {recordFirst ? [record, ...opens] : [...opens, record]}
        </div>
        {file && (
          <p className="mt-4 mb-0 text-ui text-muted-foreground">
            {way.lead}{" "}
            <button
              type="button"
              data-testid="nothing-here-looked"
              className="cursor-pointer bg-transparent p-0 text-foreground underline underline-offset-3"
              onClick={() => showCard(file.path, () => actions.setPanelOpen(true))}
            >
              {way.link}
            </button>{" "}
            {way.tail}
          </p>
        )}
      </section>
    </div>
  );
}
