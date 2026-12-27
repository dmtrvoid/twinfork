// What the canvas says in place of the site (the status package's zone): the review's status while it is
// not up (`CanvasStatus`, when `statusInCanvas` says so), the screen that failed (`Unavailable`), and the
// wait for a web app that has not answered «/» yet (`Waiting`).
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { WaitingService } from "../../../compare/view.js";
import { WAIT_VIEW_MS } from "../../../text/rules.js";
import { PairStatusBody } from "../pairs/PairStatusBody";
import { Link } from "../router";
import { useCompare } from "./model";

/**
 * The review's status in the canvas (the review is not up: `statusInCanvas`; or asked for by its address,
 * `/pair/<hash>`): the status body without a page around it — its own head of 40 with the buttons, the width of
 * the canvas.
 */
export function CanvasStatus({ hash }: { hash: string }) {
  return (
    <div data-testid="canvas-status" className="flex min-h-0 flex-1 flex-col">
      <PairStatusBody hash={hash} />
    </div>
  );
}

/**
 * The screen failed: nothing to show but a way to the status (a review that is not up shows the
 * status itself, `statusInCanvas`). Up with no web app that answered «/» yet: the screen waits by
 * itself (`Waiting`).
 */
export function Unavailable({ hash }: { hash: string }) {
  const { state } = useCompare();
  if (state.status === "waiting" && state.appWait) return <Waiting hash={hash} />;
  return (
    <div className="m-auto flex max-w-140 flex-col justify-center gap-2.5 px-6 py-8 text-center">
      <h1 className="text-title font-medium">Could not open the comparison</h1>
      <p className="text-ui text-muted-foreground">{state.error ?? "Unknown error."}</p>
      <div>
        <Button asChild variant="soft" size="24">
          <Link href={`/pair/${hash}`}>Open environment status</Link>
        </Button>
      </div>
    </div>
  );
}

/** «web (apps/web)», a service at the project's top — its name alone. */
const named = (services: WaitingService[]) =>
  services.map((s) => (s.cwd === "." ? s.service : `${s.service} (${s.cwd})`)).join(", ");

/**
 * No web app of the branch has answered «/» yet — a
 * first compile. While the screen asks it shows the seconds since it began; past the limit it says so.
 */
function Waiting({ hash }: { hash: string }) {
  const { state, actions } = useCompare();
  const wait = state.appWait;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (wait?.over) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [wait?.over]);
  if (!wait) return null;
  const who = named(wait.services);
  const status = (
    <Button asChild variant="soft" size="24">
      <Link href={`/pair/${hash}`}>Open environment status</Link>
    </Button>
  );
  return (
    <div
      data-app-wait={wait.over ? "over" : "asking"}
      className="m-auto flex max-w-140 flex-col items-center justify-center gap-2.5 px-6 py-8 text-center"
    >
      {wait.over ? (
        <>
          <h1 className="text-title font-medium">No branch service answers HTML at “/”</h1>
          <p className="text-ui text-muted-foreground">
            {who} did not answer for {WAIT_VIEW_MS / 1000} s.
          </p>
          <div className="flex gap-2.5">
            <Button variant="pri" size="24" onClick={() => actions.waitAgain()}>
              Try again
            </Button>
            {status}
          </div>
        </>
      ) : (
        <>
          <h1 className="text-title font-medium">Waiting for the branch's web service</h1>
          <p className="text-ui text-muted-foreground">
            {who} {wait.services.length > 1 ? "have" : "has"} not answered “/” yet — a first compile
            can take a while.
          </p>
          <span className="inline-flex items-center gap-2 text-meta text-muted-foreground">
            <Loader2 className="size-3.25 animate-spin" />
            Asking again · {Math.max(0, Math.floor((now - wait.since) / 1000))} s
          </span>
          <div>{status}</div>
        </>
      )}
    </div>
  );
}
