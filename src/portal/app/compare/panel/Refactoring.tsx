// The section «Refactoring» at the top of the list — the edits that did not
// change the screen, apart from the decisions, accepted with one button; the code read in a panel over the canvas (Z).
// What is in it — review/refactoring.ts, never a condition here. «Code changed · N», «No difference as the pages opened · other
// input was not tried», where each file's edit stands (`placeWords`), one «✓ Looked, accept»; no setting under it.
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MapFile } from "../../../../branchmap/types.js";
import { placeWords } from "../../../../review/place-words.js";
import {
  holding,
  type RefactoringSection,
  refactoringOf,
  toAccept,
} from "../../../../review/refactoring.js";
import type { ReviewItem } from "../../../../review/types.js";
import { QUIET, REFACTORING } from "../../../../text/review-words.js";
import { decides } from "../fresh-press";
import { useCompare } from "../model";
import { useGroupSay } from "../review/ItemActions";
import { isQuietFile, useReviewView } from "../review/state";
import { Delta } from "./Origin";
import { FileName, QuietFiles } from "./QuietFiles";

/** The section of the review on screen; null — nothing of the branch is a refactoring. */
export function useRefactoring(): RefactoringSection | null {
  const view = useReviewView();
  return useMemo(() => (view ? refactoringOf([...view.byId.values()], view.round) : null), [view]);
}

/** The files the panel of code shows, in the section's order: components, the server's half of an answer, the client's. */
export function codePaths(s: RefactoringSection, map: readonly MapFile[]): string[] {
  const api = new Set(s.api.map((i) => i.id));
  const server = map.filter((f) => f.backend.some((u) => api.has(u))).map((f) => f.path);
  return [...new Set([...s.code.map(pathOf), ...server, ...s.adapted.map(pathOf)])];
}

const pathOf = (i: ReviewItem) => (i.subject.kind === "file" ? i.subject.path : i.id);

function FileRow({ path, map }: { path: string; map: readonly MapFile[] }) {
  const { state } = useCompare();
  const f = map.find((m) => m.path === path);
  // The file's page has a value base says differently on every open — «the same» is less sure there.
  const on = f?.at.group === "behind-action" ? f.at.on : [];
  const noisy = state.pageNoise.length > 0 && on.includes(state.path);
  // Where the edit stands, and the page it runs on as that opens: the one in front when the file is on it.
  const place = f?.at.group === "behind-action" && f.at.place;
  const where = place
    ? placeWords(place, on.includes(state.path) ? state.path : (on[0] ?? null))
    : null;
  return (
    <>
      <div
        className="flex min-h-6 items-center gap-2 border-t border-border/60 py-0.75"
        data-testid={`refactoring-file:${path}`}
      >
        <span className="min-w-0 flex-1">
          <FileName path={path} />
        </span>
        {f && <Delta file={f} />}
      </div>
      {where && (
        <p
          className="pb-0.75 text-meta text-kind-changed-ink"
          data-testid={`refactoring-place:${path}`}
        >
          {where}
        </p>
      )}
      {noisy && (
        <p className="pb-0.75 text-meta text-kind-changed-ink" data-testid="refactoring-noise">
          {QUIET.cannotSee.noise} {QUIET.cannotSee.todo}
        </p>
      )}
    </>
  );
}

export function RefactoringBlock() {
  const { state, actions } = useCompare();
  const s = useRefactoring();
  const map = state.branchmap?.files ?? [];
  const members = s ? holding(s).map((i) => i.id) : [];
  const { accept, undo, taken, busy, error, can, accepts, held } = useGroupSay(members);
  if (!s) return null;
  const open = toAccept(s);
  const holds = members.length > 0;
  const codeSet = new Set(s.code.map(pathOf));
  const quietSet = new Set(s.quiet.map(pathOf));
  // The quiet block speaks only of pages with no item (`isQuietFile`).
  const quiet = map.filter((f) => quietSet.has(f.path) && isQuietFile(f, state.entries));
  if (!holds && !quiet.length) return null;
  const pages = new Set(
    map.flatMap((f) => (codeSet.has(f.path) && f.at.group === "behind-action" ? f.at.on : [])),
  ).size;
  const server = codePaths(s, map).filter((p) => !codeSet.has(p));
  const review = holds && (
    <Button
      variant="soft"
      size="22"
      className="w-full"
      data-testid="refactoring-review"
      onClick={() => actions.openCode(!state.codePanel)}
    >
      {REFACTORING.review} <span className="text-muted-foreground">Z</span>
    </Button>
  );
  return (
    <section
      data-testid="section:refactoring"
      data-state={!holds ? "quiet" : open.length ? "open" : "accepted"}
      data-open={open.length}
      className="px-1 pt-2.5"
    >
      <div className="pb-1 text-caption text-muted-foreground uppercase">{`${REFACTORING.section} · ${members.length + quiet.length}`}</div>
      {holds && (
        <div
          className={cn(
            "rounded-lg border bg-card px-2.5 py-2",
            state.codePanel && "border-ring ring-1 ring-ring",
          )}
        >
          <div className="text-ui font-medium">{REFACTORING.title}</div>
          <div className="text-meta text-muted-foreground">
            {REFACTORING.sub(s.code.length + server.length, pages)}
          </div>
          <div className="mt-1.5">
            {s.code.map((i) => (
              <FileRow key={i.id} path={pathOf(i)} map={map} />
            ))}
          </div>
          {s.api.map((i) => (
            <div key={i.id} className="mt-1.5 text-meta" data-testid={`refactoring-api:${i.id}`}>
              <div>
                <span className="font-medium">{REFACTORING.api}</span>{" "}
                {"label" in i.subject ? i.subject.label : i.id}
              </div>
              {"detail" in i.subject && (
                <div className="text-muted-foreground">{i.subject.detail}</div>
              )}
              {server.map((p) => (
                <FileRow key={p} path={p} map={map} />
              ))}
              <p
                className="mt-1 text-meta text-kind-changed-ink"
                data-testid="refactoring-api-warn"
              >
                ⚠ {REFACTORING.apiWarn}
              </p>
            </div>
          ))}
          <div className="mt-2 flex flex-col gap-1.25">
            {review}
            {open.length > 0 ? (
              <Button
                variant="pri"
                size="22"
                className="w-full"
                disabled={!can || !accepts || busy}
                title={held}
                data-testid="refactoring-accept"
                {...decides(`refactoring-accept:${open.length}`)}
                onClick={() => void accept()}
              >
                {REFACTORING.accept}
              </Button>
            ) : (
              <div className="flex items-center gap-2 text-meta">
                <span className="text-state-done">✓ {REFACTORING.accepted}</span>
                {can && taken.length > 0 && (
                  <Button
                    variant="soft"
                    size="22"
                    disabled={busy}
                    data-testid="refactoring-undo"
                    {...decides(`refactoring-undo:${taken.length}`)}
                    onClick={() => void undo()}
                  >
                    ↶ Undo
                  </Button>
                )}
              </div>
            )}
            {error && <span className="text-meta font-medium text-danger">{error}</span>}
          </div>
        </div>
      )}
      {quiet.length > 0 && (
        <div className={cn(holds && "mt-1.5")}>
          <QuietFiles files={quiet} />
        </div>
      )}
    </section>
  );
}
