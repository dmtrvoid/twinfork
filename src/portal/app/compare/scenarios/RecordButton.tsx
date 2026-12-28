// The record control of the canvas toolbar and the dialog that names and saves a recording.
// Idle: a 22 px icon «●» whose hint is «Record scenario  R». Recording: a dark pill «0:12 · 3 steps» with a stop
// square at its end (`RecordPill`; the narrow window's line has the same pill, NarrowChrome.tsx). Stop opens the dialog
// (a bottom sheet in the narrow window): a name (the first page by default), the steps, a note about the login — or
// «Nothing recorded» when no click or typing came.
//
// The dialog is drawn once for the whole portal (App.tsx), not by the
// toolbar — a recording stopped where there is no toolbar (a narrow window, the toolbar folded, the status in the canvas,
// another screen) ends in it all the same; with steps in it, only «Save» and «Discard» close it (Esc or a click beside it
// would throw the recording away without a word); a page that holds a recording, or one waiting for its name, makes the
// browser ask before a reload or a closed tab.
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import { UNSTABLE } from "../../../../agent/step-rules.js";
import { capOf } from "../../../../compare/keytable.js";
import type { Step } from "../../../../compare/steps.js";
import { describeStep } from "../../../../compare/steps.js";
import { defaultName, validName } from "../../../../scenarios/names.js";
import { KEY_HINT } from "../../../../text/key-words.js";
import { plural } from "../../../../text/labels.js";
import { keeper } from "../../../keeper";
import { heardKey } from "../../shell/layers";
import { TOOL_WITH_WORD, TOOL_WORD, WORD_YIELDS } from "../chrome-parts";
import { useLeaveGuard } from "../leave-guard";
import { type CompareActions, useCompare } from "../model";
import { pressChangeKey } from "../panel/reason-mode";
import { layer, toggleRecording, touchFiles, useLayer } from "./runs";

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** A ticking `Date.now()` while `on`; the recording timer reads it. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/**
 * R starts and stops recording (the key table: not while typing, not with a modifier) — unless it is the open change's, whose
 * way it shows (panel/reason-mode.ts).
 */
export function useRecordHotkey(actions: CompareActions) {
  const { state } = useCompare();
  const recording = state.recording !== null;
  const ready = state.status === "ready";
  const hash = state.view?.hash;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (heardKey(e) !== "record") return;
      if (pressChangeKey("record", hash)) return e.preventDefault();
      if (!ready && !recording) return;
      toggleRecording(actions, recording);
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, recording, ready, hash]);
}

/**
 * The toolbar's record control. Where it stands is the toolbar's business; its look is the same on any width
 * (`word` — its word beside the dot, where the toolbar has the room).
 */
export function RecordButton({ className, word = false }: { className?: string; word?: boolean }) {
  const { state, actions } = useCompare();
  return (
    <>
      {state.recording ? (
        // The pill keeps its own look: the caller's class is the idle icon's (the toolbar's `bg-transparent size-5.5`
        // took the pill's dark ground away — white words on white, a stop nobody saw).
        <RecordPill />
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-22"
              disabled={state.status !== "ready"}
              onClick={() => toggleRecording(actions, false)}
              aria-label={KEY_HINT.record}
              className={cn(className, word && TOOL_WITH_WORD)}
            >
              <span aria-hidden className="size-2 rounded-full bg-current" />
              {word && <span className={cn(TOOL_WORD, WORD_YIELDS)}>Record</span>}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Record scenario <Kbd variant="quiet">{capOf("record")}</Kbd>
          </TooltipContent>
        </Tooltip>
      )}
    </>
  );
}

/** The dark pill of a recording that is going: the clock, the steps so far, a stop square. It stops it (the sheet follows). */
export function RecordPill({ className }: { className?: string }) {
  const { state, actions } = useCompare();
  const rec = state.recording;
  const now = useNow(rec !== null);
  if (!rec) return null;
  return (
    <button
      type="button"
      data-testid="record-pill"
      onClick={() => toggleRecording(actions, true)}
      aria-label={KEY_HINT.stopRecord}
      title={KEY_HINT.stopRecord}
      className={cn(
        "inline-flex h-5.5 shrink-0 items-center gap-1.5 rounded-full bg-foreground pr-0.75 pl-2 text-meta whitespace-nowrap text-background tabular-nums",
        FOCUS_OUTLINE,
        className,
      )}
    >
      <span aria-hidden className="size-1.75 rounded-full bg-background" />
      <span>
        {clock(now - rec.since)} · {rec.steps} {plural(rec.steps, "step", "steps")}
      </span>
      <span aria-hidden className="grid size-4 place-items-center rounded-full bg-background/20">
        <span className="size-1.75 rounded-sm bg-background" />
      </span>
    </button>
  );
}

/** A recording is going, here or in this page's sheet: the browser asks before this page is reloaded or closed. */
export function useRecordingGuard() {
  const recording = useCompare().state.recording !== null;
  useLeaveGuard(recording);
}

const GLYPH: Record<Step["type"], string> = {
  goto: "↗",
  click: "●",
  hover: "○",
  input: "⌨",
  scroll: "↕",
  wait: "⏱",
  key: "⎋",
  keys: "⌨",
  drag: "⇢",
  answer: "⇄",
  data: "≡",
  date: "⏱",
  command: "▷",
  request: "⇄",
};

/** One frame for both shapes of the form: a dialog at the centre, a bottom sheet in the narrow window. */
function Frame({
  narrow,
  title,
  description,
  children,
}: {
  narrow: boolean;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const { draft } = useLayer();
  // «Nothing recorded» closes any way; a recording with steps only by «Save» or «Discard» (their `close`).
  const onOpenChange = (open: boolean) =>
    !open && draft?.steps.length === 0 && layer.set({ draft: null, draftHash: null });
  if (narrow) {
    return (
      <Sheet open={draft !== null} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          handle
          showCloseButton={false}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="max-h-[88dvh] overflow-y-auto"
        >
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
          {children}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={draft !== null} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="max-h-[88dvh] overflow-y-auto"
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** The dialog after a recording stopped. Open while the layer holds a draft. */
export function SaveScenarioSheet({ narrow }: { narrow: boolean }) {
  const { draft, draftHash } = useLayer();
  const empty = draft !== null && draft.steps.length === 0;
  useLeaveGuard(draft !== null && !empty);
  return (
    <Frame
      narrow={narrow}
      title={empty ? "Nothing recorded" : "Save scenario"}
      description={
        empty ? "No clicks or typing happened" : "Name and steps of the recorded scenario"
      }
    >
      {draft && draftHash && <SaveForm key={draft.start + draft.steps.length} hash={draftHash} />}
    </Frame>
  );
}

function SaveForm({ hash }: { hash: string }) {
  const { draft, list, hash: shown } = useLayer();
  // The names taken are the list of the pair on screen; a draft saved from another pair's screen has no such list here.
  const taken = new Set((shown === hash ? (list ?? []) : []).map((s) => s.name));
  const [name, setName] = useState(() => defaultName(draft?.start ?? "/", taken));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!draft) return null;

  const close = () => layer.set({ draft: null, draftHash: null });
  const nameError = !validName(name)
    ? "Letters, digits, “-”, “_”, “.”; up to 80 characters"
    : taken.has(name)
      ? "That name exists"
      : null;
  const unstable = draft.unstable.filter((u) => u !== UNSTABLE.password);
  const passwords = draft.steps.filter((s) => s.type === "input" && s.secret).length;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await keeper.scenarios.save(hash, name, {
        version: 1,
        name,
        start: draft.start,
        steps: draft.steps,
        source: "person",
      });
      touchFiles();
      close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (!draft.steps.length) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-ui text-muted-foreground">
          No clicks or typing happened while recording. Recording starts from page{" "}
          <span className="font-mono">{draft.start}</span>.
        </p>
        <div className="mt-1.5 flex justify-end gap-1.5">
          <Button variant="soft" size="24" onClick={close}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!nameError && !busy) void save();
      }}
    >
      <label className="flex items-center justify-between gap-2 rounded-lg border px-2.25 py-1 font-mono text-ui focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
        <span className="sr-only">Scenario name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value.trim())}
          aria-invalid={nameError !== null}
          className="min-w-0 flex-1 bg-transparent py-0.5 outline-none"
        />
        <span className="font-sans text-meta text-muted-foreground">.json</span>
      </label>
      <p
        className={cn(
          "text-meta text-muted-foreground",
          nameError === "That name exists" && "text-danger",
        )}
      >
        {nameError ?? "Letters, digits, “-”, “_”, “.”; up to 80 characters"}
      </p>
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0 text-ui">
        {[{ type: "goto", path: draft.start } as Step, ...draft.steps].map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: steps have no ids; the list is static
          <li key={i} className="flex gap-2 py-0.5">
            <span className="w-3.5 shrink-0 text-center text-muted-foreground">
              {GLYPH[s.type]}
            </span>
            <span className="min-w-0 break-words">
              {describeStep(s)}
              {s.type === "input" && s.secret && (
                <span className="ml-1.5 font-medium text-foreground">fragile?</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {(unstable.length > 0 || passwords > 0) && (
        <div className="rounded-md bg-sunk px-2 py-1.5 text-ui">
          <b className="font-medium text-foreground">fragile?</b>{" "}
          {[
            passwords > 0 ? `${UNSTABLE.password} — this step will stop the run` : null,
            ...[...new Set(unstable)],
          ]
            .filter(Boolean)
            .join("; ")}
        </div>
      )}
      <p className="mt-1.5 text-meta text-muted-foreground">
        Login is not recorded — the test user from the config does it. The scenario stays with you
        until it is sent to the branch.
      </p>
      {error && <p className="text-ui font-medium text-danger">{error}</p>}
      <div className="mt-1.5 flex justify-end gap-1.5">
        <Button type="button" variant="soft" size="24" onClick={close}>
          Discard
        </Button>
        <Button type="submit" variant="pri" size="24" disabled={nameError !== null || busy}>
          Save
        </Button>
      </div>
    </form>
  );
}
