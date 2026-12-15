// The merge dialog's places the screen cannot prove (`Readiness.unproven`): one line each — why, the file, where —,
// what to do instead of looking, and the tick «I checked these N myself» that «Merge anyway» waits for. The lines themselves
// are in the file's card in «Decide»; here they are named, so the tick and the buttons stay in view.
import type { UnprovenFile } from "../../../../review/types.js";
import { checkedHow, linesWord, TOP_LEVEL, UNSHOWN } from "../../../../text/unshown-words.js";

const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** The places, one a line; under them what to do. */
export function UnprovenPlaces({ files }: { files: readonly UnprovenFile[] }) {
  const rows = files.flatMap((f) => f.rows);
  const device = rows.some((r) => r.beyond?.kind === "device");
  const topLevelOnly = rows.every(
    (r) =>
      r.beyond?.kind !== "device" || (r.beyond.on.length === 1 && r.beyond.on[0] === TOP_LEVEL),
  );
  return (
    <div
      data-testid="merge-beyond"
      className="max-h-[38dvh] overflow-y-auto rounded-lg border border-kind-changed/45 bg-kind-changed-soft px-2.5 py-2"
    >
      <div className="font-semibold text-kind-changed-ink">{UNSHOWN.beyondBlock}</div>
      <ul className="m-0 mt-1 list-none space-y-1 p-0 text-left">
        {files.flatMap((f) =>
          f.rows.map((r, k) => (
            <li
              key={`${f.id}:${r.line}`}
              data-testid={`merge-place:${f.path}:${r.line}`}
              className="flex flex-wrap items-baseline gap-x-1.5 text-ui"
            >
              {r.beyond && (
                <span className="rounded bg-kind-changed/25 px-1.5 py-px font-semibold text-kind-changed-ink">
                  {UNSHOWN.beyondTag(r.beyond)}
                </span>
              )}
              <span className="font-mono text-meta break-all text-foreground" title={f.path}>
                {k === 0
                  ? UNSHOWN.place(baseName(f.path), r.line, r.end)
                  : linesWord(r.line, r.end)}
              </span>
            </li>
          )),
        )}
      </ul>
      <p className="mt-1.5 text-ui text-kind-changed-ink">
        {UNSHOWN.beyondDo(device, topLevelOnly)}
      </p>
    </div>
  );
}

/** «I checked these N myself» and how — on a device, in Safari, the timer — and where it goes. */
export function CheckedTick({
  files,
  ticked,
  onTick,
}: {
  files: readonly UnprovenFile[];
  ticked: boolean;
  onTick: (on: boolean) => void;
}) {
  const reasons = files.flatMap((f) => f.rows.flatMap((r) => (r.beyond ? [r.beyond] : [])));
  return (
    <label
      data-testid="merge-checked"
      data-ticked={ticked}
      className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-sunk px-2.5 py-2 text-ui"
    >
      <input
        type="checkbox"
        className="mt-0.5"
        checked={ticked}
        onChange={(e) => onTick(e.target.checked)}
      />
      <span>
        <b className="block font-semibold text-foreground">{UNSHOWN.checked(reasons.length)}</b>
        <span className="block text-meta text-muted-foreground">
          {UNSHOWN.checkedNote(checkedHow(reasons))}
        </span>
      </span>
    </label>
  );
}
