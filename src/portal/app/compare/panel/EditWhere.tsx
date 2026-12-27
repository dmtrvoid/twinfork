// What an edit's open card says of where it shows and of the ladder of a change nobody has seen yet (ladder.ts): the row «Where» — a place a line, its records
// and the search for the one it shows on —, and under it the rung's words: what was asked of the agent, how to connect one. The
// main button of the rung is the card's (review/MainButton.tsx); the rest is here.
import { Loader2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PressedWay, PressSearch } from "../../../../places/types.js";
import type { EditSubject, ReadRow } from "../../../../review/types.js";
import { LADDER_WORDS, PLACE_WORDS } from "../../../../text/place-words.js";
import { nothingSeen, type Rung } from "../ladder";
import { useCompare } from "../model";
import {
  firstOf,
  placesOfEdit,
  placeView,
  pressedFrom,
  pressFrom,
  stateWords,
} from "../places-view";
import { askedLine } from "./pile-lines";
import { Line } from "./RowParts";

/**
 * The way by the app's buttons: where the walk stands, the buttons that lead to the edit, why the last of them is the
 * person's to press.
 */
function EditWayLine({ way, walk, here }: { way?: PressedWay; walk?: PressSearch; here: boolean }) {
  const { actions } = useCompare();
  if (way) {
    const last = way.steps.at(-1);
    return (
      <div className="mt-1.75" data-testid="edit-way">
        <WhereHead>{here ? PLACE_WORDS.wayHere : PLACE_WORDS.wayThere}</WhereHead>
        <span className="mt-px block text-meta">
          {PLACE_WORDS.way(
            way.path,
            way.steps.map((s) => s.name),
          )}
        </span>
        {way.kept && last && !here && (
          <Line className="text-kind-changed-ink">{PLACE_WORDS.kept(last.name, way.kept)}</Line>
        )}
      </div>
    );
  }
  if (walk?.state !== "looking") return null;
  return (
    <div className="mt-1.75" data-testid="edit-pressing">
      <WhereHead>{PLACE_WORDS.somewhere}</WhereHead>
      <span className="mt-1 flex items-center gap-1.25 text-meta">
        <Loader2 aria-hidden className="size-3 shrink-0 animate-spin text-muted-foreground" />
        {PLACE_WORDS.pressing(walk.tried)}
      </span>
      <Button
        variant="ghost"
        size="22"
        className="mt-1 -ml-2"
        data-testid="press-stop"
        onClick={() => actions.stopSearch()}
      >
        {PLACE_WORDS.stop}
      </Button>
    </div>
  );
}

const WhereHead = ({ children }: { children: ReactNode }) => (
  <div className="text-caption font-semibold tracking-wide text-muted-foreground uppercase">
    {children}
  </div>
);

/** The walk by the app's buttons that looks for the edit too; undefined — none, or it was seen. */
export function useWalk(edit: EditSubject): PressSearch | undefined {
  const { state } = useCompare();
  return nothingSeen(edit)
    ? pressedFrom(state.places, pressFrom(placesOfEdit(state.places, edit.uid), firstOf(state)))
    : undefined;
}

/** The row «Where»: one line a place; above every page or where the code does not say — said once. */
export function EditWhere({
  edit,
  lead,
  here,
}: {
  edit: EditSubject;
  lead?: string;
  /** The page on screen shows it: the way that led here is all there is to say. */
  here: boolean;
}) {
  const { state, actions } = useCompare();
  const mine = placesOfEdit(state.places, edit.uid);
  const walk = useWalk(edit);
  const way = mine?.way;
  const line = <EditWayLine way={way} walk={walk} here={here} />;
  if (here) return way ? line : null;
  if (!mine || (!mine.places.length && !mine.everywhere && !mine.untold.length)) return null;
  // The walk says more than «the code does not tell», and than «opened, not there» of the page it starts from.
  if (way || (walk && !mine.places.some((p) => p.search || p.known > 1))) return line;
  const views = mine.places.map((p) => placeView(p, state.path));
  // A record found somewhere is where to go: the other places' first known records are guesses beside it, and drew the eye off
  // the found one (five seconds, f2: 4 of 10 clicks went to such a guess).
  const found = views.some((v) => v.state.kind === "found");
  return (
    <div className="mt-1.75" data-testid="edit-where">
      {walk?.state === "looking" && line}
      <WhereHead>{PLACE_WORDS.where(mine.places.length)}</WhereHead>
      {mine.everywhere && <Line>{PLACE_WORDS.everywhere}</Line>}
      {mine.untold.length > 0 && !mine.places.length && (
        <Line className="text-kind-changed-ink">{PLACE_WORDS.untold(mine.untold)}</Line>
      )}
      <ul className="m-0 list-none p-0">
        {views.map((v, i) => {
          const app = mine.places[i]?.app ?? null;
          // The record the card's own button opens is not offered twice.
          const open =
            v.open?.path === lead || (found && v.state.kind !== "found") ? undefined : v.open;
          return (
            <li
              key={v.key}
              className="mt-1 border-t border-border pt-1"
              data-testid={`place-row:${v.key}`}
              data-place={v.state.kind}
            >
              <div className="flex items-baseline justify-between gap-1.5">
                <b className="min-w-0 truncate text-meta font-semibold">{v.name}</b>
                {v.count && (
                  <span className="shrink-0 text-caption text-muted-foreground">{v.count}</span>
                )}
              </div>
              <span className="block truncate font-mono text-caption text-muted-foreground">
                {v.at}
              </span>
              <span
                className={cn(
                  "mt-px flex items-center gap-1.25 text-meta",
                  v.state.kind === "shown" ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {v.state.kind !== "shown" && (
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full border border-dashed border-muted-foreground"
                  />
                )}
                <span data-testid="place-state">
                  {/* «Opened …: not there» is the card's own line already: said once. */}
                  {v.state.kind === "not-on" && edit.looked?.length
                    ? PLACE_WORDS.openedNotThere
                    : stateWords(v.state)}
                </span>
              </span>
              {v.unread && <Line>{v.unread}</Line>}
              {v.tabs && <Line className="text-kind-changed-ink">{PLACE_WORDS.tabs}</Line>}
              {(open || v.look || v.stop) && (
                <div className="mt-1 flex flex-wrap items-center gap-1.25">
                  {open && (
                    <Button
                      variant="soft"
                      size="22"
                      className="max-w-full"
                      data-testid={`place-open:${v.key}`}
                      data-address={open.path}
                      onClick={() =>
                        app && app !== state.app && state.view?.apps.some((a) => a.service === app)
                          ? actions.setApp(app, open.path)
                          : actions.open(open.path)
                      }
                    >
                      <span className="truncate">{PLACE_WORDS.open(open.text || open.path)}</span>
                      <span aria-hidden>→</span>
                    </Button>
                  )}
                  {v.look && (
                    <Button
                      variant="soft"
                      size="22"
                      data-testid={`place-look:${v.key}`}
                      onClick={() => actions.searchPlace(v.key)}
                    >
                      {v.look}
                    </Button>
                  )}
                  {v.stop && (
                    <Button
                      variant="ghost"
                      size="22"
                      data-testid={`place-stop:${v.key}`}
                      onClick={() => actions.stopSearch()}
                    >
                      {PLACE_WORDS.stop}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Under «Where»: what the rung says — nothing visible and who can show it, the agent's own word. `asked` — what became of the ask. */
export function RungNote({
  rung,
  edit,
  asked,
}: {
  rung: Rung;
  edit: EditSubject;
  asked: ReadRow["asked"];
}) {
  if (rung.n === 0) return null;
  return (
    <div className="mt-1.75 border-t border-border pt-1" data-testid="edit-rung" data-rung={rung.n}>
      <p className="m-0 text-meta font-medium">{LADDER_WORDS.nothingVisible}</p>
      {edit.testsDiffer?.length ? <Line>{LADDER_WORDS.testsDiffer(edit.testsDiffer)}</Line> : null}
      {edit.testsRunning && <Line>{LADDER_WORDS.testsRunning}</Line>}
      {asked && <Line>{askedLine(asked, Date.now())}</Line>}
      {rung.kind === "connect" && <ConnectAgent />}
      {edit.refactoring && (
        <Line className="italic">
          {LADDER_WORDS.agentSays(edit.refactoring)} {LADDER_WORDS.noTest}
        </Line>
      )}
    </div>
  );
}

/** Rung 3: no agent works on the branch — what the person can do, and how to connect one, folded. */
export function ConnectAgent() {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const lines = state.agent?.connect ?? [];
  return (
    <>
      <Line>{LADDER_WORDS.noAgent}</Line>
      {lines.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          data-testid="connect-agent"
          className="mt-0.5 cursor-pointer text-meta text-muted-foreground underline decoration-border underline-offset-3"
          onClick={() => setOpen(!open)}
        >
          {LADDER_WORDS.connect}
        </button>
      )}
      {open && (
        <pre
          className="m-0 mt-1 overflow-x-auto rounded-sm border border-border px-1.5 py-1 font-mono text-caption whitespace-pre-wrap text-muted-foreground"
          data-testid="connect-lines"
        >
          {lines.join("\n")}
        </pre>
      )}
    </>
  );
}
