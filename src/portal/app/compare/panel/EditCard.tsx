// The card of an edit of the branch: its number, its name («Save → Save preferences», «What “Add expense” does»), what it
// changed and where, whether it was on screen. Chosen, it opens: the difference it is looked at by — the way of a number, the
// changes inside an element —, the other places it shows on, what the agent's check of it gave, its buttons and its thread.
// What the person says goes to the edit, whichever of its differences is in front.
import { Play } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import {
  alikeIn,
  briefOf,
  type EditRow,
  leadOf,
  lineOn,
  linesOf,
} from "../../../../compare/edit-rows.js";
import { capOf } from "../../../../compare/keytable.js";
import { type Entry, isElement, isLive, isOffPage } from "../../../../compare/list.js";
import { pickedEdit, pickedEntry } from "../../../../compare/rows.js";
import { pageName } from "../../../../data/head.js";
import type { EditSubject } from "../../../../review/types.js";
import { EDIT_WORDS } from "../../../../text/edit-words.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { FILE_CARD, REFACTORING } from "../../../../text/review-words.js";
import { UNSHOWN } from "../../../../text/unshown-words.js";
import { ExplainBrief } from "../ExplainLines";
import { aroundOf, seen, type Way, wayOf } from "../edit-way";
import { headline, WasNow } from "../headline";
import { ItemTile } from "../ItemTile";
import { LookText } from "../LookText";
import { ladderOf, type Rung } from "../ladder";
import { useCompare } from "../model";
import { placesOfEdit, searchesOf } from "../places-view";
import { AcceptMark } from "../review/AcceptMark";
import { CardComposer } from "../review/Composer";
import { ItemActions } from "../review/ItemActions";
import { AgentWord, ChangedNote } from "../review/marks";
import { type Mark, useMarkOf, useReviewView } from "../review/state";
import { Thread } from "../review/Thread";
import { useUnseen } from "../review/unseen";
import { playOne, toggleRecording, useLayer } from "../scenarios/runs";
import { CheckNote } from "./CheckNote";
import { DataSub } from "./DataItem";
import { AskAgent, EditWhere, RungNote, useWalk } from "./EditWhere";
import { EntryDetail, LensOf } from "./ItemCard";
import { RouteNote } from "./RouteNote";
import { Card, CardHead, type CardMode, Line, opens } from "./RowParts";
import { StepsUnder } from "./StepsUnder";

/** The other differences shown before «N more». */
const PLACES_SHOWN = 4;

export function EditCard({ row, mode }: { row: EditRow; mode: CardMode }) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const mark = useMarkOf(row.uid);
  const { edit } = row;
  const selected = pickedEdit(state.selection) === row.uid;
  const accepted = mark.verdict === "accepted";
  const acts = opens(mode) || !selected;
  const open = selected && opens(mode) && !!view;
  const select = () => actions.select(row.uid);
  const nothing = edit.tier === "nothing";
  // The difference the edit is looked at by: the way to it is told here.
  const lead = row.evidence.find((e) => e.uid === pickedEntry(state.selection)) ?? leadOf(row);
  return (
    <Card
      data-testid={mode === "aside" ? `selected-item:${row.uid}` : `item:${row.uid}`}
      data-edit={edit.name.kind}
      data-shown={howSeen(row)}
      data-of={`\u241e${row.evidence.map((e) => e.uid).join("\u241e")}\u241e`}
      selected={selected}
      done={accepted && !selected}
      className={cn(nothing && !accepted && "ring-1 ring-kind-changed/50 ring-inset")}
    >
      <CardHead
        n={row.n}
        title={
          <>
            {nothing && <NothingTag />}
            <EditTitle edit={edit} />
          </>
        }
        lines={<EditLines row={row} mark={mark} open={open} />}
        muted={accepted}
        current={selected}
        onSelect={select}
        mark={
          view && (
            <AcceptMark
              id={row.uid}
              label={edit.label}
              mark={mark}
              // What the page on screen shows is looked at before it is accepted.
              shown={row.here !== null}
              selected={selected}
              onSelect={select}
            />
          )
        }
      />
      {acts && <Thread id={row.uid} className="mt-1.75" />}
      {open ? (
        <>
          <EditDetail row={row} />
          <CardComposer id={row.uid} />
        </>
      ) : (
        !selected &&
        !row.here &&
        !accepted && (
          <>
            <NeedsAction row={row} />
            <WayButton row={row} className="mt-1.75" />
          </>
        )
      )}
      {/* The parting at a click is said on a card that is not open too. */}
      {!open && row.evidence.map((e) => isElement(e) && <CheckNote key={e.uid} uid={e.uid} />)}
      <StepsUnder uids={row.evidence.map((e) => e.uid)} />
      {acts && <RouteNote entry={lead ?? { uid: row.uid }} />}
    </Card>
  );
}

/** An edit's name as the list says it: what stood there struck through. */
export function EditTitle({ edit }: { edit: EditSubject }) {
  const { was, text } = edit.title;
  return was === undefined ? text : <WasNow before={was} after={text} />;
}

/** «Changes nothing»: it runs nowhere — a question to the agent rather than a change to look at. */
function NothingTag() {
  return (
    <span className="mr-1.25 inline-block rounded-sm border border-kind-changed px-1 align-[1px] text-caption leading-4 font-semibold text-kind-changed-ink uppercase">
      {EDIT_WORDS.nothing}
    </span>
  );
}

/** The pages as the app's own links call them: «Website», not an address. */
function useNames(): (pages: readonly string[] | undefined) => string[] {
  const { seen: links } = useCompare().state;
  return (pages) => [...new Set((pages ?? []).map((p) => pageName(p, links)))];
}

/** Where an edit not shown was looked for, in words; undefined — none of its pages was open yet, or it is found by now. */
function useLookedFor(edit: EditSubject): string | undefined {
  const { looked, unread } = edit;
  const names = useNames();
  const walk = useWalk(edit);
  const { places } = useCompare().state;
  if (placesOfEdit(places, edit.uid)?.way) return undefined;
  if (walk?.state === "done" && walk.tried) return EDIT_WORDS.notBehind(walk.tried);
  if (unread?.length) return EDIT_WORDS.unread(names(unread));
  return looked?.length ? EDIT_WORDS.notThere(names(looked)) : undefined;
}

/** The quiet lines under the name: the kind and the place, whether it was seen, what the round says of it. */
function EditLines({ row, mark, open }: { row: EditRow; mark: Mark; open: boolean }) {
  const { state } = useCompare();
  const { edit } = row;
  const index = useReviewView()?.edits;
  const brief = open ? undefined : briefOf(row, index);
  const agent = mark.agent && <AgentWord state={mark.agent} fixed={mark.verdict === "fixed"} />;
  const maybe = row.evidence.filter((e) => row.maybe.has(e.uid)).length;
  const how = howSeen(row);
  const unseen = useUnseen(row.uid);
  const lookedFor = useLookedFor(edit);
  return (
    <>
      <Line>
        {edit.tier === "nothing" ? (
          edit.nowhere ? (
            LADDER_WORDS.nowhereLine(edit.nowhere.how)
          ) : (
            EDIT_WORDS.nothingWhy
          )
        ) : (
          <LookText text={lineOn(row, state.path)} />
        )}
        {agent && " · "}
        {agent}
      </Line>
      {brief && <ExplainBrief line={brief.line} more={brief.more} />}
      {edit.rows?.map((r) => (
        <Line key={r.file} className="text-kind-changed-ink">
          <span data-testid="row-changes">{FILE_CARD.changesRows(r.counts)}</span>
        </Line>
      ))}
      {edit.tier !== "nothing" && (
        <Seen
          how={how}
          // The page was opened and nothing of it is there: said where, not «not yet».
          looked={how === "no" ? lookedFor : undefined}
          note={toldBy(edit) ?? (how === "no" && maybe > 0 ? EDIT_WORDS.maybe(maybe) : undefined)}
        />
      )}
      {(edit.notes ?? []).map((n) => (
        <Line key={`${n.file}:${n.line}`} className="text-kind-changed-ink">
          {n.reads ? UNSHOWN.stillRead(n.reads) : n.beyond ? UNSHOWN.beyondTag(n.beyond) : null}
        </Line>
      ))}
      {(unseen === "accepted" || unseen === "seen-since") && (
        <Line className="font-medium text-kind-changed-ink">
          <span data-testid="accepted-unseen">
            {unseen === "seen-since" ? EDIT_WORDS.seenSince : EDIT_WORDS.acceptedUnseenHere}
          </span>
        </Line>
      )}
      <ChangedNote mark={mark} />
    </>
  );
}

/** Where an edit stands with the screen: shown on this page, maybe on it, on another, nowhere yet. */
type HowSeen = "here" | "maybe" | "yes" | "same" | "tested" | "no";

/** Seen with no difference of its own: what told it, said beside where it was seen. */
const toldBy = (edit: EditSubject): string | undefined =>
  edit.shown.length
    ? undefined
    : edit.led?.how === "ran"
      ? EDIT_WORDS.ranHere
      : edit.alone || edit.led
        ? EDIT_WORDS.newInBranch
        : undefined;

const howSeen = (row: EditRow): HowSeen => {
  if (row.here === "sure") return "here";
  if (seen(row)) return "yes";
  // The tests of both versions confirm it changes nothing (the ladder's rung 1).
  if (row.edit.tested?.length) return "tested";
  // The agent's own way to it was played, or its components drew this: both versions are the same. A way that did not reach
  // the change says nothing of it.
  if ((row.edit.checks?.length && !row.edit.notReached) || row.edit.drawn) return "same";
  return row.here === "maybe" ? "maybe" : "no";
};

const SEEN_WORD: Record<HowSeen, string> = {
  here: EDIT_WORDS.shownHere,
  maybe: EDIT_WORDS.maybeShown,
  yes: EDIT_WORDS.shown,
  same: EDIT_WORDS.same,
  tested: LADDER_WORDS.tested,
  no: EDIT_WORDS.notShown,
};

/** «● Shown here», «◌ Not shown — opened Website: not there»: a full dot — a difference of it was on screen. */
function Seen({ how, looked, note }: { how: HowSeen; looked?: string; note?: string }) {
  return (
    <span className="mt-1 flex items-center gap-1.25 text-meta" data-seen={how}>
      <span
        aria-hidden
        className={cn(
          "size-2 shrink-0 rounded-full",
          how === "here" && "bg-foreground",
          (how === "yes" || how === "same" || how === "tested") && "bg-muted-foreground",
          (how === "no" || how === "maybe") && "border border-dashed border-muted-foreground",
        )}
      />
      <span
        data-looked={looked ? "" : undefined}
        className={
          looked ? "text-kind-changed-ink" : how === "here" ? undefined : "text-muted-foreground"
        }
      >
        {looked ?? SEEN_WORD[how]}
        {note && ` · ${note}`}
      </span>
    </span>
  );
}

/** The chosen edit opened: what it is looked at by, its other places, the agent's check, its buttons. */
function EditDetail({ row }: { row: EditRow }) {
  const { state, actions } = useCompare();
  const at = row.evidence.find((e) => e.uid === pickedEntry(state.selection));
  const { edit } = row;
  const index = useReviewView()?.edits;
  const checks = edit.checks ?? [];
  const way = useWay(row);
  const looked = useNames()(edit.looked);
  const mark = useMarkOf(row.uid);
  // A change nobody has seen yet: its rung of the ladder says the main button (ladder.ts).
  const rung = ladderOf({
    edit,
    here: !!row.here,
    way,
    search: searchesOf(placesOfEdit(state.places, row.uid)),
    pressing: useWalk(edit)?.state === "looking",
    agent: state.agent,
    asked: mark.verdict === "remark",
    canRecord: !state.recording,
  });
  // Nothing of it was on screen and there is somewhere to look: going there is the card's main button.
  const first = rung ? (
    rungButton(rung, row)
  ) : row.here || seen(row) || !way ? undefined : way.kind !== "action" ? (
    <WayButton row={row} main />
  ) : edit.unread?.length || state.recording ? undefined : (
    <RecordWay />
  );
  return (
    <div data-edit-detail>
      {/* Where in the code the number breaks, and on what that stands. */}
      {at?.kind === "data" && (
        <Line className="mt-1.75">
          <DataSub root={at.root} />
        </Line>
      )}
      {at && <EntryDetail entry={at} made={linesOf(at, edit, index)} />}
      <Places row={row} at={at} />
      {/* What runs nowhere has no place: its rung says where Twinfork looked. */}
      {rung?.kind !== "nowhere" && (
        <EditWhere
          edit={edit}
          here={!!row.here}
          lead={way?.kind === "page" ? way.page : undefined}
        />
      )}
      {/* Whoever else reads this answer is not on this screen. */}
      {row.evidence.some((e) => e.kind === "api-shape" && !e.gone) && (
        <Line className="mt-1.75 text-kind-changed-ink">
          <span data-testid="api-warn">{REFACTORING.apiWarn}</span>
        </Line>
      )}
      {((checks.length > 0 && !edit.notReached) || edit.drawn) && (
        <div
          className="mt-1.75 border-l border-border pl-2 text-meta text-muted-foreground"
          data-testid="edit-check"
        >
          <p className="m-0">
            <b className="font-medium text-foreground">{EDIT_WORDS.same}.</b>{" "}
            {checks.length ? checks.map(EDIT_WORDS.check).join(" ") : EDIT_WORDS.drawnSame}
            {!checks.length && looked.length > 0 && ` ${EDIT_WORDS.openedOn(looked)}`}
          </p>
        </div>
      )}
      {!row.here && <NeedsAction row={row} />}
      {rung && <RungNote rung={rung} edit={edit} />}
      <ItemActions
        id={row.uid}
        first={first}
        lens={at && <LensOf entry={at} alike={alikeIn(row)} />}
        more={
          <>
            {!row.here && !first && <WayButton row={row} />}
            {checks.map((name) => (
              <Button
                key={name}
                variant="soft"
                size="22"
                data-testid={`replay:${name}`}
                onClick={() => void playOne({ name }, "all", actions)}
              >
                <Play className="size-3" />
                Replay
              </Button>
            ))}
            <CodeButton edit={edit} />
          </>
        }
      />
    </div>
  );
}

/** The main button of a rung of the ladder; undefined — the rung has none (looking, asked, tested: «Accept» is it). */
function rungButton(rung: Rung, row: EditRow): ReactNode {
  if (rung.kind === "open") return <WayButton row={row} main />;
  if (rung.kind === "nowhere")
    return rung.ask && !rung.asked ? <AskAgent edit={row.edit} nowhere /> : undefined;
  if (rung.kind === "ask")
    return rung.asked ? undefined : <AskAgent edit={row.edit} missed={rung.missed} />;
  if (rung.kind === "connect" || rung.kind === "quiet")
    return rung.record ? <RecordWay /> : undefined;
  return undefined;
}

/** Every place the edit was seen at, the one in front marked; those that may be another edit's said so. */
function Places({ row, at }: { row: EditRow; at: Entry | undefined }) {
  const { actions } = useCompare();
  const [all, setAll] = useState(false);
  // What stands under a number of its own is said by that number's tree.
  const places = row.evidence.filter((e) => !("under" in e && e.under));
  if (places.length < 2) return null;
  const shown = all ? places : places.slice(0, PLACES_SHOWN);
  return (
    <ul className="m-0 mt-1.75 flex list-none flex-col gap-px p-0" data-testid="edit-places">
      {shown.map((e) => (
        <li key={e.uid}>
          <button
            type="button"
            data-testid={`place:${e.uid}`}
            aria-current={e.uid === at?.uid || undefined}
            onClick={() => actions.select(e.uid)}
            className={cn(
              "flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-sm px-1 py-0.5 text-left text-meta hover:bg-muted",
              e.uid === at?.uid && "bg-muted",
            )}
          >
            <ItemTile kind={e.kind} />
            <span className="min-w-0 flex-1 truncate">
              {headline(e).main}
              {row.maybe.has(e.uid) && (
                <span className="text-muted-foreground"> · {EDIT_WORDS.maybeHere}</span>
              )}
            </span>
            {!isLive(e) && !isOffPage(e) && (
              <span className="max-w-1/2 shrink-0 truncate font-mono text-caption text-muted-foreground">
                {e.page}
              </span>
            )}
          </button>
        </li>
      ))}
      {places.length > shown.length && (
        <li>
          <button
            type="button"
            className="cursor-pointer px-1 text-meta text-muted-foreground underline decoration-border underline-offset-3"
            onClick={() => setAll(true)}
          >
            {EDIT_WORDS.morePlaces(places.length - shown.length)}
          </button>
        </li>
      )}
    </ul>
  );
}

/** Its page is open and does not show it: what is left is the person's to do there, or to look for. */
function NeedsAction({ row: { edit }, row }: { row: EditRow }) {
  // A page the comparison does not read whole asks for a look, not for an action.
  if (useWay(row)?.kind !== "action" || edit.unread?.length) return null;
  return (
    <p className="m-0 mt-1 text-meta text-muted-foreground">
      {edit.everywhere ? EDIT_WORDS.needsSearch : EDIT_WORDS.needsAction}
    </p>
  );
}

/** No way to it is known: the person takes it in both versions, and Twinfork keeps the steps. `keyed` — R is this button's here. */
export function RecordWay({ keyed = true }: { keyed?: boolean }) {
  const { actions } = useCompare();
  return (
    <Button
      size="22"
      variant="pri"
      data-testid="record-way"
      aria-keyshortcuts={keyed ? capOf("record") : undefined}
      onClick={() => toggleRecording(actions, false)}
    >
      <span aria-hidden className="size-2 rounded-full bg-danger" />
      {EDIT_WORDS.record}
      {keyed && (
        <Kbd variant="quiet" aria-hidden>
          {capOf("record")}
        </Kbd>
      )}
    </Button>
  );
}

/**
 * The way to an edit not on screen: to the place it was seen at — by the steps that led there —, else the page whose code it
 * is in, else the way the agent left on this page. None — nothing is known to open, or the page is open already and the edit
 * waits for an action on it.
 */
function WayButton({
  row,
  className,
  main,
}: {
  row: EditRow;
  className?: string;
  /** The card's main button: nothing of the edit was seen, this is where to look. */
  main?: boolean;
}) {
  const { state, actions } = useCompare();
  const way = useWay(row);
  if (way === null || way.kind === "action") return null;
  const steps = way.kind === "pressed" ? way.way.steps.length : "steps" in way ? way.steps : 0;
  const go = () => {
    if (way.kind === "agent") void playOne({ name: way.scenario }, "all", actions);
    // The button it ends at is the person's to press: this is the press.
    else if (way.kind === "pressed" && way.way.kept)
      actions.walkTo(row.uid, way.way.path, way.way.steps);
    // Choosing the edit goes there, whichever input chooses it (controller.ts `select`).
    else actions.select(row.uid);
  };
  const page = pageOf(way, state.path);
  const button: ReactNode = (
    <Button
      variant={main ? "pri" : "soft"}
      size="22"
      className="max-w-full"
      title={page}
      data-testid={`open-edit:${row.uid}`}
      data-address={page}
      data-steps={steps || undefined}
      onClick={go}
    >
      <span className="truncate">{wayWord(way, page)}</span>
      {steps === 0 && <span aria-hidden>→</span>}
    </Button>
  );
  return className ? <div className={className}>{button}</div> : button;
}

/** The address the way opens; undefined — it starts where the screen is. */
function pageOf(way: Exclude<Way, { kind: "action" }>, here: string): string | undefined {
  if (way.kind === "state") return way.way.kind === "link" ? way.way.path : here;
  return "page" in way ? way.page : undefined;
}

/** «Open “Website”», «▶ Go there · 3 steps»: an address is opened, steps are taken for the person. */
function wayWord(way: Exclude<Way, { kind: "action" }>, page: string | undefined): string {
  if (way.kind === "agent") return EDIT_WORDS.goAgent(way.steps);
  if (way.kind === "pressed") {
    const { steps, kept } = way.way;
    const last = steps.at(-1);
    return kept && last ? EDIT_WORDS.press(last.name) : EDIT_WORDS.go(steps.length);
  }
  if ("steps" in way && way.steps > 0) return EDIT_WORDS.go(way.steps);
  if (way.kind === "back") return EDIT_WORDS.again;
  return EDIT_WORDS.open(("name" in way && way.name) || page || "");
}

function useWay(row: EditRow): Way | null {
  const { state } = useCompare();
  const { list } = useLayer();
  return wayOf(row, aroundOf(state, list ?? []));
}

/** The lines of the edit, over the canvas: for the one who reads code; the card itself says none of it. */
function CodeButton({ edit }: { edit: EditSubject }) {
  const { state, actions } = useCompare();
  const file = edit.parts[0]?.file;
  if (!file) return null;
  return (
    <Button
      variant="ghost"
      size="22"
      aria-pressed={state.openFile === file}
      data-testid="edit-code"
      data-file={file}
      onClick={() => actions.openFile(state.openFile === file ? null : file)}
    >
      {EDIT_WORDS.code}
    </Button>
  );
}
