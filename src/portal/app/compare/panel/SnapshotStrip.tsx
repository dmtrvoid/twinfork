// The strip over the review list about the work not committed in the branch's folder:
// - the folder has work the review does not show (`Pair.uncommitted`, on any review — the commit's or a snapshot's):
//   «Not committed: index.html changed · 12 s ago», «Show latest» (the snapshot now — the same start as a new commit's,
//   `reviewTip`) and «Always show latest» (`Pair.followEdits`: the keeper takes the quiet edits itself — whole ones; an
//   edit left half way is named here instead, with «Show it anyway»);
// - the review is a snapshot and nothing is newer: «Not committed · snapshot 20:14», «Back to the commit» (the tip as
//   committed) and «Always show latest» / «Stop following».
// The pair restarts only on a press, or with «Always show latest» on.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ago, SNAPSHOT, UNCOMMITTED } from "../../../../text/shell-words.js";
import type { Pair } from "../../../../types.js";
import { ActionError, attempt } from "../../pairs/action-errors";
import { useNow } from "../../pairs/status-parts";
import { navigate } from "../../router";
import { useCompare } from "../model";

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function SnapshotStrip({ className }: { className?: string }) {
  const { state, actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const pair: Pair | null | undefined = state.pair;
  const work = pair?.uncommitted;
  const now = useNow(!!work);
  const hash = state.view?.hash ?? pair?.hash;
  if (!hash || !pair || (!work && !pair.snapshot)) return null;
  const following = pair.followEdits === true;
  const scope = `snapshot:${hash}`;
  const act = async (failed: string, run: () => Promise<void>) => {
    setBusy(true);
    await attempt(scope, failed, run);
    setBusy(false);
  };
  const start = async (opts?: { committed?: boolean }) => {
    // The limit of live reviews: the person decides which to stop on the status screen.
    if ((await actions.reviewTip(opts)).state === "limit") navigate(`/pair/${hash}`);
  };
  // Only what holds «Always show latest» back is said: without it the person takes the work by hand, whole or not.
  const broken = following ? work?.broken : undefined;
  const showLatest = () => void act(UNCOMMITTED.failed, () => start());
  const follow = (on: boolean) =>
    void act(UNCOMMITTED.failed, async () => {
      await actions.followEdits(on);
      // On: the latest is shown now, the quiet edits after it — an edit left half way is not.
      if (on && work && !work.broken) await start();
    });
  const back = () => void act(UNCOMMITTED.failed, () => start({ committed: true }));

  // Newer work in the folder: a card in the colour of «changed»; the review on a snapshot of it — a quiet strip.
  const snapshot = pair.snapshot;
  const title = broken
    ? UNCOMMITTED.brokenTitle
    : work
      ? UNCOMMITTED.title(UNCOMMITTED.files(work.files, work.count), ago(now - work.at))
      : SNAPSHOT.title(clock(snapshot?.at ?? 0));
  const text = broken
    ? UNCOMMITTED.broken(broken)
    : following
      ? work
        ? UNCOMMITTED.following
        : SNAPSHOT.text(snapshot?.files ?? 0, true)
      : !work
        ? SNAPSHOT.text(snapshot?.files ?? 0, false)
        : snapshot
          ? UNCOMMITTED.onSnapshot(clock(snapshot.at))
          : UNCOMMITTED.onCommit;
  return (
    <div
      data-testid={work ? "uncommitted-line" : "snapshot-strip"}
      data-following={following || undefined}
      className={cn("shrink-0 border-b", work ? "p-2" : "px-2.5 py-2", className)}
    >
      <div
        className={cn(
          "flex flex-col gap-0.5",
          work && "rounded-md border border-kind-changed/40 bg-kind-changed-soft px-2.5 py-2",
        )}
      >
        <div className={cn("text-ui font-medium", work && "text-kind-changed-ink")}>
          <span className={cn(!work && "text-agent-ink")} aria-hidden>
            {work ? "●" : "✎"}
          </span>{" "}
          {title}
        </div>
        <div className={cn("text-meta", work ? "text-foreground" : "text-muted-foreground")}>
          {text}
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {work ? (
            <Button
              variant={broken ? "soft" : "pri"}
              size="22"
              disabled={busy}
              onClick={showLatest}
            >
              {busy ? UNCOMMITTED.taking : broken ? UNCOMMITTED.showAnyway : UNCOMMITTED.show}
            </Button>
          ) : (
            <Button variant="soft" size="22" disabled={busy} onClick={back}>
              {SNAPSHOT.back}
            </Button>
          )}
          <Button variant="soft" size="22" disabled={busy} onClick={() => follow(!following)}>
            {following ? UNCOMMITTED.stop : UNCOMMITTED.always}
          </Button>
        </div>
        <ActionError scope={scope} dense className="mt-1" />
      </div>
    </div>
  );
}
