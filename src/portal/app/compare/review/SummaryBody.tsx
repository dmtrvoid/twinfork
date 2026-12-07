// «Summary»: a few sentences about the branch from what the review saw. Opening the dialog
// sends nothing — the pair keeper asks the Anthropic API only when the person presses the button.
// The line and «Show what is sent» come from the keeper's own `summaryInput`, so what is shown is what is sent. Without a key it says why.
// A dialog in the middle, as the other decisions; red is only
// an error.
import { CircleCheck, SquareArrowOutUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { SummaryPreview } from "../../../../summary/summary.js";
import { plural } from "../../../../text/labels.js";
import { DECISION, SUMMARY_WORD } from "../../../../text/review-words.js";
import { keeper } from "../../../keeper";
import { useCompare } from "../model";
import { DecisionActions, DecisionTitle } from "./DecisionShell";

// The keeper reports a missing key as the SDK's own error; say it plainly.
const NO_KEY = /api[ _-]?key|authentication|auth/i;

type Phase =
  | { at: "idle" }
  | { at: "sending" }
  | { at: "done"; text: string; time: string; items: number }
  | { at: "error"; message: string };

const clock = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const items = (n: number) => `${n} ${plural(n, "item", "items")}`;

/** The box of an error: the only red of the dialog. */
const BAD = "rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-2 text-ui";

export function SummaryBody() {
  const { state, actions } = useCompare();
  const hash = state.view?.hash;
  const [preview, setPreview] = useState<SummaryPreview | null>(null);
  const [changed, setChanged] = useState(false);
  const [phase, setPhase] = useState<Phase>({ at: "idle" });
  const [shown, setShown] = useState(false);

  // Reading what would go out asks the keeper only for its own text; nothing reaches the API.
  useEffect(() => {
    if (!hash) return;
    let alive = true;
    keeper.review
      .summaryInput(hash)
      .then((p) => alive && setPreview(p))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hash]);

  // What is sent is named by the hash of the text on the screen: if the review moved on, the keeper
  // refuses (409), the text is read again, and the person looks before pressing once more.
  const send = () => {
    if (!hash || !preview || phase.at === "sending") return;
    setPhase({ at: "sending" });
    setChanged(false);
    keeper.review
      .summary(hash, preview.hash)
      .then((r) => setPhase({ at: "done", text: r.text, time: clock(), items: preview.items }))
      .catch((e: Error & { status?: number }) => {
        if (e.status !== 409) return setPhase({ at: "error", message: e.message });
        setPhase({ at: "idle" });
        setChanged(true);
        setShown(true);
        keeper.review
          .summaryInput(hash)
          .then(setPreview)
          .catch(() => {});
      });
  };

  const done = phase.at === "done" ? phase : null;
  return (
    <>
      <DecisionTitle sub="From the intent, items, API and schema — no code">
        {DECISION.summary}
      </DecisionTitle>

      <div className="flex flex-col gap-2 text-ui">
        {changed && phase.at === "idle" && <p className={BAD}>{SUMMARY_WORD.changed}</p>}

        {done ? (
          <>
            <p className="text-item whitespace-pre-wrap">{done.text}</p>
            <p className="flex items-center gap-1.5 text-muted-foreground" data-sent>
              <CircleCheck className="size-3.25" aria-hidden />
              Sent to Anthropic API at {done.time} · {items(done.items)}
            </p>
          </>
        ) : (
          <div className="flex gap-2 rounded-md bg-sunk px-2.25 py-1.75">
            <SquareArrowOutUpRight className="mt-0.5 size-3.25 shrink-0" aria-hidden />
            <div>
              <b className="font-medium">Sent to the Anthropic API:</b> branch intent, page URLs (no
              parameters), item texts “before → after”, changed file paths and item states. No code.
              {preview && (
                <div className="mt-0.75 text-muted-foreground">
                  Now {items(preview.items)}, at most {preview.max} at a time (not accepted first).
                  We wait up to {preview.timeoutSec} s for the answer.
                </div>
              )}
            </div>
          </div>
        )}

        {phase.at === "error" && (
          <div className={BAD} data-error>
            <p>
              <b className="font-semibold text-danger">Could not write the summary.</b>
              {NO_KEY.test(phase.message) && (
                <>
                  {" "}
                  No Anthropic API key: set <code>ANTHROPIC_API_KEY</code> in the environment
                  Twinfork runs in and press “Send” again.
                </>
              )}
            </p>
            <details className="mt-1.5">
              <summary className="cursor-pointer text-muted-foreground">Details</summary>
              <pre className="mt-1 font-mono text-meta break-words whitespace-pre-wrap text-muted-foreground">
                {phase.message}
              </pre>
            </details>
          </div>
        )}

        {!done && preview && (
          <details
            open={shown}
            onToggle={(e) => setShown((e.currentTarget as HTMLDetailsElement).open)}
          >
            <summary className="cursor-pointer font-medium">Show what is sent</summary>
            <pre
              className="mt-1.5 max-h-56 overflow-auto rounded-md bg-sunk px-2.25 py-1.75 font-mono text-meta break-words whitespace-pre-wrap"
              data-outgoing-text
            >
              {preview.text}
            </pre>
          </details>
        )}

        {phase.at === "idle" && <p>Nothing leaves until you press “Send”.</p>}
        {phase.at === "sending" && <p>Writing the summary…</p>}
      </div>

      <DecisionActions>
        <Button variant="ghost" size="24" onClick={() => actions.setSheet(null)}>
          Close
        </Button>
        <Button
          variant={done ? "soft" : "pri"}
          size="24"
          disabled={phase.at === "sending" || !hash || !preview}
          onClick={send}
        >
          {done ? "Send again" : "Send to Anthropic API"}
        </Button>
      </DecisionActions>
    </>
  );
}
