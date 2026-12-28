// The compare screen: toolbar, banners and the live site in the workspace's canvas, with the change
// list beside it and the lens over it. Everything is read from the compare store; the store is the
// live controller, or a fixture with `?fixture=<name>`.

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { loginOnIn, useLocation } from "../router";
import { Canvas } from "../shell/Canvas";
import { useFoldPanel } from "../shell/fold-keys";
import { useWorkspace } from "../shell/layout";
import { useAutoLensFollow, usePageChange } from "./auto-lens";
import { CanvasChrome } from "./CanvasChrome";
import { createCompareController, setPanelPlace } from "./controller";
import { DataBand } from "./DataBand";
import { FileStrip } from "./FileStrip";
import { watchFreshPresses } from "./fresh-press";
import { useHotkeys, useIsWide } from "./hooks";
import { panelLink } from "./keys";
import { Lens } from "./Lens";
import { useLeaveGuard } from "./leave-guard";
import { type CompareStore, lazyStore, provideCompareStore, useCompare } from "./model";
import { PanelBoundary } from "./PanelError";
import { TestCard } from "./panel/BaseTests";
import { CriticalQuestion } from "./panel/CriticalQuestion";
import { usePanelLayout } from "./panel/layout";
import { ItemPanel } from "./panel/Panel";
import { NewInBranch } from "./panel/ReasonLens";
import { useHasEditedForm } from "./panel/step-wrong";
import { useSelectionEndsWithReview } from "./review/done-selection";
import { DraftOwner, useHasUnsavedWords } from "./review/draft";
import { ReviewSheets } from "./review/ReviewSheets";
import { ShowGlass } from "./ShowGlass";
import { Site } from "./Site";
import { useRecordHotkey, useRecordingGuard } from "./scenarios/RecordButton";
import { toggleRecording } from "./scenarios/runs";
import { useAgentAutoplay } from "./scenarios/useAgentAutoplay";
import { useReplayFromCli } from "./scenarios/useReplayFromCli";
import { statusInCanvas } from "./status-in-canvas";
import { CanvasStatus, Unavailable } from "./Unavailable";

// One store per pair (and fixture), so a StrictMode double render does not build two
// controllers; the entry goes away when the screen does.
const stores = new Map<string, CompareStore>();

/**
 * The fixtures are for the browser tests and the dev server only: the production build has no
 * `?fixture=` and none of their data. The test build is made in mode «fixtures»
 * (scripts/build-web.ts); elsewhere the condition is false at build time and the import is gone.
 */
const loadFixtures =
  import.meta.env.DEV || import.meta.env.MODE === "fixtures" ? () => import("./fixtures") : null;

function storeFor(hash: string, fixture: string | null, loginOn: boolean): CompareStore {
  const key = `${hash}|${fixture ?? ""}`;
  let store = stores.get(key);
  if (!store) {
    store =
      fixture && loadFixtures
        ? lazyStore(() => loadFixtures().then((m) => m.fixtureStore(fixture)))
        : createCompareController(hash, undefined, loginOn);
    stores.set(key, store);
  }
  return store;
}

/**
 * The compare screen in the workspace's frame (shell/Workspace.tsx): the canvas — its top chrome and the
 * live site, outlined in the colour of the version on top — and the review panel beside it or under it.
 * The agent's built-in window (`/review/<branch>`, ReviewWindow.tsx) and any window narrower than the
 * sidebar's threshold (shell/layout.ts: `useWorkspace().narrow`) have one line on top and no split view. `strip` goes above everything.
 *
 * The screen is put together from the parts: `CanvasChrome` (the
 * canvas), `Site` (scenarios), `CanvasStatus` / `Unavailable` (status), `ItemPanel` (the panel), `Lens`
 * and `ReviewSheets`.
 */
export function CompareScreen({ hash, strip = null }: { hash: string; strip?: ReactNode }) {
  const { search } = useLocation();
  const fixture = new URLSearchParams(search).get("fixture");
  // The login mode follows the address: «Login mode» in the toolbar switches the address, and so
  // does the pair card opening the same pair the other way.
  const loginOn = loginOnIn(search);
  const [store] = useState(() => storeFor(hash, fixture, loginOn));
  provideCompareStore(store);
  useEffect(() => {
    void store.actions.setLogin(loginOn);
  }, [store, loginOn]);
  useEffect(() => {
    const key = `${hash}|${fixture ?? ""}`;
    stores.set(key, store);
    store.attach?.();
    return () => {
      // Leaving the screen (a link, the back button) while recording stops the recording: its steps
      // go to the sheet that names and saves them (the scenario layer's draft), and the controller that held them goes.
      if (store.get().recording) toggleRecording(store.actions, true);
      store.dispose?.();
      stores.delete(key);
    };
  }, [hash, fixture, store]);
  return (
    <DraftOwner.Provider value={hash}>
      <CompareView hash={hash} strip={strip} />
    </DraftOwner.Provider>
  );
}

function CompareView({ hash, strip }: { hash: string; strip: ReactNode }) {
  const { state, actions } = useCompare();
  const layout = usePanelLayout();
  const { narrow } = useWorkspace();
  const wide = useIsWide();
  // No split view in a narrow window: each version would shrink below reading size.
  useEffect(() => {
    if (narrow && state.mode === "split") actions.setMode("overlay");
  }, [narrow, state.mode, actions]);
  // On a phone (a window under the threshold, whoever opened it) the panel opens collapsed: the bar keeps
  // the current item, the site keeps the room.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the screen opens
  useEffect(() => {
    if (!wide) actions.setPanelOpen(false);
  }, []);
  // The callout in the pages points where the panel is.
  const onPage = usePageChange() !== null;
  // A change decided on the line under the site: there.
  const place = !wide ? "bar" : onPage ? "line" : layout.side === "right" ? "right" : "below";
  useEffect(() => setPanelPlace(place), [place]);
  // On a narrow window the list lies over half of the site: an item picked in it gives the site its room back — its place is
  // lit there, its card stays under it.
  const picked = state.selection?.uid ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: as an item is picked, not while the list is open with one
  useEffect(() => {
    if (!wide && picked) actions.setPanelOpen(false);
  }, [picked]);
  // The keys read the state as it is when pressed, not as it was when the listener was added.
  const now = useRef(state);
  now.current = state;
  const get = useCallback(() => now.current, []);
  useHotkeys(actions, get);
  useAutoLensFollow(state, actions, wide);
  // The last decision taken, nothing of the accepted item stays lit over the site (review/done-selection.ts).
  useSelectionEndsWithReview();
  // F of the shell's listener folds this screen's panel too.
  useFoldPanel(useCallback(() => panelLink(now.current, actions), [actions]));
  // A decision control does not take a pointer's press the moment it appears or changes (fresh-press.ts).
  useEffect(() => watchFreshPresses(), []);
  useRecordHotkey(actions);
  // A reload or a closed tab asks first while words are typed and not saved, or a recording is going.
  const unsavedWords = useHasUnsavedWords();
  const editedForm = useHasEditedForm();
  useLeaveGuard(unsavedWords || editedForm);
  useRecordingGuard();
  // Scenario runs started from the terminal (`twinfork replay`) play here.
  useReplayFromCli(hash);
  // The agent's scenario walked by the screen itself on opening.
  useAgentAutoplay(hash);

  useEffect(() => {
    document.title = state.view ? `${state.view.branch} · compare · Twinfork` : "Twinfork";
  }, [state.view]);

  if (state.status === "error" || state.status === "waiting") {
    return (
      <Canvas>
        {strip}
        <Unavailable hash={hash} />
      </Canvas>
    );
  }
  const down = statusInCanvas(state);

  return (
    <>
      <div
        className={cn(
          "relative flex min-h-0 flex-1 gap-1.5",
          layout.side === "right" ? "flex-row" : "flex-col",
        )}
      >
        <Canvas version={down ? null : state.top} inUse={!state.highlight}>
          <CanvasChrome hash={hash} narrow={narrow} down={down} strip={strip} />
          {down ? <CanvasStatus hash={hash} /> : <Site />}
          <TestCard />
          <FileStrip />
          <DataBand />
          <NewInBranch />
        </Canvas>
        {state.status === "ready" && (
          <PanelBoundary
            layout={layout}
            where={`in the items panel · pair ${hash} · branch ${state.view?.branch ?? "unknown"}`}
          >
            <div
              className={cn("contents", !state.highlight && "*:opacity-45")}
              // While the site is in use the list is out of the way: a press in it is the way back, and decides nothing yet.
              onClickCapture={(e) => {
                if (state.highlight) return;
                actions.oneChange();
                if ((e.target as Element).closest("[data-decides]")) e.stopPropagation();
              }}
            >
              <ItemPanel />
            </div>
          </PanelBoundary>
        )}
      </div>
      <Lens />
      <ShowGlass />
      <ReviewSheets />
      <CriticalQuestion />
    </>
  );
}
