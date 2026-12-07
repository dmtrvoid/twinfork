// The section «Tests» of the list, after
// Behaviour. Its head counts the items and the critical ones and has «✓ Accept N» — every item that is not critical, as a
// group's buttons (`useGroupSay`), with «↶ Undo K»; the critical ones are accepted one by one on their own cards. Under the
// items — the line of the run (`TestsStatus`): it stands here even with no item (running, waiting, clean).
import { Button } from "@/components/ui/button";
import { isCriticalTest } from "../../../../basetests/types.js";
import type { BaseTestEntry, Entry } from "../../../../compare/list.js";
import { BASE_TESTS_WORDS as W } from "../../../../text/basetests-words.js";
import { GROUP, SECTION_WORDS } from "../../../../text/group-words.js";
import { decides } from "../fresh-press";
import { useGroupSay } from "../review/ItemActions";
import { TestsStatus, useTestsLine } from "./BaseTests";
import { EntryCard } from "./ItemCard";
import type { CardMode } from "./RowParts";

/** The tests' items split once: the critical ones (accepted one by one) and the plain ones (the section's «Accept N»). */
const byCritical = (tests: readonly BaseTestEntry[]) => ({
  critical: tests.filter(isCriticalTest),
  plain: tests.filter((e) => !isCriticalTest(e)),
});

/** The tests' items in the section's order: the critical first, each part in the order it came. */
export const testsInOrder = (entries: readonly Entry[]): BaseTestEntry[] => {
  const { critical, plain } = byCritical(
    entries.filter((e): e is BaseTestEntry => e.kind === "test"),
  );
  return [...critical, ...plain];
};

export function TestsSection({
  entries,
  mode,
  faint,
}: {
  entries: readonly BaseTestEntry[];
  mode: CardMode;
  faint?: boolean;
}) {
  const line = useTestsLine();
  const { critical, plain } = byCritical(entries);
  const { open, taken, accept, undo, busy, error, can, accepts, held } = useGroupSay(
    plain.map((e) => e.uid),
  );
  if (line.kind === "off" && !entries.length) return null;
  return (
    <section data-section="tests" data-testid="tests-section">
      <div className="flex items-center gap-1.5 px-1 pt-2.5 text-caption text-muted-foreground uppercase">
        <span>{SECTION_WORDS.head(SECTION_WORDS.tests, entries.length)}</span>
        {critical.length > 0 && (
          <span className="text-kind-removed-ink normal-case" data-testid="tests-critical">
            · {W.criticalCount(critical.length)}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1.5 normal-case">
          {can && open.length > 0 && (
            <Button
              variant="soft"
              size="22"
              disabled={busy || !accepts}
              title={held ?? W.acceptPlainTitle}
              data-testid="tests-accept"
              {...decides(`group-accept:tests:${open.length}`)}
              onClick={() => void accept()}
            >
              {W.acceptPlain(open.length)}
            </Button>
          )}
          {can && taken.length > 0 && (
            <Button
              variant="soft"
              size="22"
              disabled={busy}
              data-testid="tests-undo"
              {...decides(`group-undo:tests:${taken.length}`)}
              onClick={() => void undo()}
            >
              {GROUP.undo(taken.length)}
            </Button>
          )}
        </span>
      </div>
      {error && <p className="m-0 px-1 text-meta font-medium text-danger">{error}</p>}
      <div className={faint ? "opacity-50" : undefined}>
        {entries.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1.25 p-0 pt-2" data-test-items>
            {entries.map((e) => (
              <EntryCard key={e.uid} entry={e} mode={mode} />
            ))}
          </ul>
        )}
        <div className="px-0 pt-2">
          <TestsStatus />
        </div>
      </div>
    </section>
  );
}
