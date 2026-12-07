// Noise on screen: the button «Always
// differs — don't compare» under a noise item's «Accept» / «Comment» (soft, not the main one); the grey row under the
// list while the project has marked fields, «1 noisy field not compared · Noisy fields…»; and what it opens — the
// project's noisy fields, marked by the person («Unmark») and found by base's second asks (no button: re-checked on
// each review). A dialog in the middle, as the decisions about
// the branch; in a narrow window a bottom sheet. Marking needs no dialog: the item goes, the row stays as its trace.
import { Ban, Info } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { DataRoot, NoisyField } from "../../../../data/types.js";
import { NOISE } from "../../../../text/data-words.js";
import { useWorkspace } from "../../shell/layout";
import { useCompare } from "../model";
import { ACTS } from "../review/ItemActions";

const same = (a: NoisyField, b: NoisyField) => a.request === b.request && a.field === b.field;

/** A noise item's tile: the data kind's «#» in grey — base's own variation, no version's change. */
export const NOISE_TILE = "bg-muted-foreground text-background";

/** Under a noise item's actions: mark its field for the project — the item goes at once. */
export function NoiseButton({ root }: { root: DataRoot }) {
  const { actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const field = root.noise;
  if (root.verdict !== "noise" || !field || field.marked) return null;
  return (
    <div className={ACTS}>
      <Button
        variant="soft"
        size="22"
        data-noise-mark
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void actions
            .markNoise({ request: field.request, field: field.field }, true)
            .finally(() => setBusy(false));
        }}
      >
        <Ban aria-hidden />
        {NOISE.button}
      </Button>
    </div>
  );
}

/** One row of the table: the request, the field, how it got here, «Unmark» for a marked one. */
function FieldRow({ f, marked }: { f: NoisyField; marked: boolean }) {
  const { actions } = useCompare();
  const [busy, setBusy] = useState(false);
  return (
    <tr data-noisy-field={`${f.request} ${f.field}`} data-marked={marked} className="border-b">
      <td className="px-1.5 py-2 font-mono text-caption">{f.request}</td>
      <td className="px-1.5 py-2 font-mono text-caption">{f.field || NOISE.wholeAnswer}</td>
      <td className="px-1.5 py-2">{marked ? NOISE.marked : NOISE.found}</td>
      <td className="px-1.5 py-1.5 text-right">
        {marked ? (
          <Button
            variant="soft"
            size="22"
            data-unmark
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void actions.markNoise(f, false).finally(() => setBusy(false));
            }}
          >
            {NOISE.unmark}
          </Button>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
    </tr>
  );
}

/** The dialog in a window ≥ 768, the bottom sheet in a narrower one (the decisions' rule, review/DecisionShell.tsx). */
function Shell({
  open,
  onOpenChange,
  title,
  lead,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  lead: ReactNode;
  children: ReactNode;
}) {
  const { wide } = useWorkspace();
  if (!wide) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" handle className="max-h-[88dvh] overflow-y-auto">
          <SheetTitle className="text-title font-semibold">{title}</SheetTitle>
          <SheetDescription className="text-ui">{lead}</SheetDescription>
          {children}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent width={560} className="max-h-[calc(100dvh-4rem)] overflow-y-auto">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{lead}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The last row of the list while the project has marked fields and the dialog it opens (frame c, decision
 * 2026-10-28: in the middle).
 */
export function NoisyRow() {
  const { state, actions } = useCompare();
  const [open, setOpen] = useState(false);
  const marked = state.noise?.marked ?? [];
  // Shown once something is marked, and kept while the dialog is open (the last «Unmark» in it).
  if (!marked.length && !open) return null;
  return (
    <>
      {marked.length > 0 && (
        <section
          data-noisy-row
          className="flex items-start gap-2 border-b px-1 py-1.75 text-meta text-muted-foreground"
        >
          <Info className="mt-px size-3.25 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            {NOISE.row(marked.length)} ·{" "}
            <button
              type="button"
              data-noisy-open
              onClick={() => {
                actions.loadNoise();
                setOpen(true);
              }}
              className="cursor-pointer bg-transparent p-0 text-foreground underline decoration-border underline-offset-3"
            >
              {NOISE.link}
            </button>
          </span>
        </section>
      )}
      <NoisySheet open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The project's noisy fields: and the values of the page on screen base says differently on another open. */
export function NoisySheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { state } = useCompare();
  const noise = state.noise;
  const marked = noise?.marked ?? [];
  const found = (noise?.found ?? []).filter((f) => !marked.some((m) => same(m, f)));
  const onPage = state.pageNoise;
  return (
    <Shell
      open={open}
      onOpenChange={onOpenChange}
      title={
        <>
          {NOISE.title}
          <span className="ml-2 text-meta font-normal text-muted-foreground">
            · {NOISE.titleNote}
          </span>
        </>
      }
      lead={NOISE.lead}
    >
      <table data-noisy-sheet className="w-full border-collapse text-meta">
        <thead>
          <tr className="border-b text-left text-caption text-muted-foreground uppercase">
            <th className="px-1.5 py-1 font-normal">Request</th>
            <th className="px-1.5 py-1 font-normal">Field</th>
            <th className="px-1.5 py-1 font-normal">How it got here</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {marked.map((f) => (
            <FieldRow key={`m␟${f.request}␟${f.field}`} f={f} marked />
          ))}
          {found.map((f) => (
            <FieldRow key={`f␟${f.request}␟${f.field}`} f={f} marked={false} />
          ))}
          {onPage.map((n) => (
            <tr key={`p␟${n.id}`} data-noisy-field={n.id} data-marked={false} className="border-b">
              <td className="px-1.5 py-2 font-mono text-caption">
                {NOISE.pageRequest(state.path)}
              </td>
              <td className="px-1.5 py-2 font-mono text-caption">{n.what || n.label}</td>
              <td className="px-1.5 py-2">
                {n.kind === "itself" ? NOISE.itselfFound : NOISE.pageFound}
              </td>
              <td className="px-1.5 py-1.5 text-right">
                <span className="text-muted-foreground">—</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!marked.length && !found.length && !onPage.length && (
        <p className="text-ui text-muted-foreground">{NOISE.none}</p>
      )}
      <p className="mt-1 text-meta text-muted-foreground">
        {NOISE.savedIn} <code className="font-mono">{NOISE.file}</code> {NOISE.savedNote}
      </p>
    </Shell>
  );
}
