// «Stop the oldest review — <branch>?»: the start over the limit of live reviews.
// The confirming button is the primary one, not red — a stop keeps
// databases, folders and the decisions, «Start» brings the review back.
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { REVIEW_DIALOG } from "../../../text/shell-words.js";
import { dateLabel } from "./format";
import type { StartReview } from "./start";

export function LimitDialog({ start }: { start: StartReview }) {
  const q = start.question;
  return (
    <AlertDialog open={!!q} onOpenChange={(open) => !open && start.cancel()}>
      {q && (
        <AlertDialogContent>
          <AlertDialogHeader className="place-items-start text-left">
            <AlertDialogTitle>
              {REVIEW_DIALOG.limitTitle} —{" "}
              <span className="font-mono whitespace-nowrap">{q.oldest.branch}</span>?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-2 leading-snug">
                <p>
                  <b className="font-medium text-foreground">{q.live} reviews</b> are running —
                  Twinfork keeps no more: each has two Postgres servers and two site versions. To
                  start{" "}
                  <b className="font-mono font-medium whitespace-nowrap text-foreground">
                    {q.target.branch}
                  </b>
                  ,{" "}
                  <b className="font-mono font-medium whitespace-nowrap text-foreground">
                    {q.oldest.branch}
                  </b>{" "}
                  stops — it was started longest ago ({dateLabel(q.oldest.startedAt)}).
                </p>
                <p>{REVIEW_DIALOG.limitKept}</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="soft" size="24">
              {REVIEW_DIALOG.cancel}
            </AlertDialogCancel>
            <Button
              variant="pri"
              size="24"
              disabled={!!start.busy}
              onClick={() => void start.confirm()}
            >
              Stop {q.oldest.branch} and start
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
