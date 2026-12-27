// The strip over the review list while the review is a snapshot of the work not committed in the branch's folder:
// «Not committed · snapshot 20:14» and «Back to the commit» (the tip as committed). Work newer than what is on screen, committed
// or not, is the line over the versions (BehindLine.tsx).
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { moment } from "../../../../text/clock.js";
import { SNAPSHOT } from "../../../../text/shell-words.js";
import { ActionError, attempt } from "../../pairs/action-errors";
import { navigate } from "../../router";
import { useCompare } from "../model";

export function SnapshotStrip({ className }: { className?: string }) {
  const { state, actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const pair = state.pair;
  const hash = state.view?.hash ?? pair?.hash;
  if (!hash || !pair?.snapshot) return null;
  const { snapshot } = pair;
  const scope = `snapshot:${hash}`;
  const back = async () => {
    setBusy(true);
    await attempt(scope, SNAPSHOT.failed, async () => {
      // The limit of live reviews: the person decides which to stop on the status screen.
      if ((await actions.reviewTip({ committed: true })).state === "limit")
        navigate(`/pair/${hash}`);
    });
    setBusy(false);
  };
  return (
    <div
      data-testid="snapshot-strip"
      className={cn("flex shrink-0 flex-col gap-0.5 border-b px-2.5 py-2", className)}
    >
      <div className="text-ui font-medium">
        <span className="text-agent-ink" aria-hidden>
          ✎
        </span>{" "}
        {SNAPSHOT.title(moment(snapshot.at))}
      </div>
      <div className="text-meta text-muted-foreground">{SNAPSHOT.text(snapshot.files)}</div>
      <div className="mt-1">
        <Button variant="soft" size="22" disabled={busy} onClick={() => void back()}>
          {SNAPSHOT.back}
        </Button>
      </div>
      <ActionError scope={scope} dense className="mt-1" />
    </div>
  );
}
