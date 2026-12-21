// The card of an item: the number, the kind's tile,
// «before → after», the quiet lines (`EntryLines`), the review's mark; selected, it opens — its own parts (a reworked
// element's changes, `ChangeList`; the properties, the data item's way), its buttons, its thread; a route to it on its
// way or stopped. Where it is drawn is its `mode` (RowParts.tsx `CardMode`): in the list, or the copy beside the list in
// What acts is in one copy only.
// Where the next packages stand: the lens (09) opens from «lens» in the selected reworked card (`ItemActions`), the
// element's changes are `ChangeList`; one item per change in the code (12) puts the pages an item is on in
// `EntryLines`; each change inside is marked in `ChangeList`'s slot.
import { ChevronDown, ChevronRight, Loader2, Search } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ItemMark } from "@/components/work";
import { cn } from "@/lib/utils";
import { isCriticalTest } from "../../../../basetests/types.js";
import type { linesOf } from "../../../../compare/edit-rows.js";
import type { Group } from "../../../../compare/groups.js";
import { capOf } from "../../../../compare/keytable.js";
import {
  differsByPage,
  type Entry,
  explainOf,
  hasElement,
  hasLens,
  isChecking,
  isElement,
  isOffPage,
  onScreen,
} from "../../../../compare/list.js";
import { pickedEntry } from "../../../../compare/rows.js";
import { GONE } from "../../../../review/subject.js";
import { TEST_CARD_WORD } from "../../../../text/basetests-words.js";
import { CHECKING_WORDS } from "../../../../text/data-words.js";
import { EXPLAIN } from "../../../../text/explain-words.js";
import { HIDDEN } from "../../../../text/hidden-words.js";
import { plural } from "../../../../text/labels.js";
import { LENS_WORDS, partsAccepted } from "../../../../text/lens-words.js";
import { NO_CHANGE } from "../../../../text/no-change-words.js";
import { ONE_CHANGE } from "../../../../text/one-change-words.js";
import { MARK_WORD, RETURN_LIST } from "../../../../text/review-words.js";
import { ChangeList } from "../ChangeList";
import { ExplainLines } from "../ExplainLines";
import { headline } from "../headline";
import { ItemTile } from "../ItemTile";
import { press } from "../key-hint";
import { CardStates } from "../LensStates";
import { LookText } from "../LookText";
import { openGroupLens, openLens } from "../lens-view";
import { useCompare } from "../model";
import { AcceptMark } from "../review/AcceptMark";
import { CardComposer } from "../review/Composer";
import { commentOn } from "../review/comment-on";
import { ItemActions, NoChangeActions } from "../review/ItemActions";
import { HintAt, useHeldHere } from "../review/KeyHint";
import { AgentWord, ChangedNote, RecheckNote } from "../review/marks";
import { POINTED } from "../review/pointed";
import { type Mark, partsIn, useMarkOf, useReviewView } from "../review/state";
import { Thread } from "../review/Thread";
import { BaseTestBody, CriticalChip } from "./BaseTests";
import { CheckNote } from "./CheckNote";
import { DataDetail, DataEcho, DataSub } from "./DataItem";
import { FoldRows } from "./FoldRows";
import { useItemFilter } from "./item-filter";
import { NOISE_TILE, NoiseButton } from "./NoisyFields";
import { isOneVersion, NoVerdictChip, ONE_VERSION_GLYPH, OneVersionCard } from "./OneVersion";
import { BackendProps, Origin } from "./Origin";
import { RouteNote, routeStatusOf } from "./RouteNote";
import { Card, CardHead, type CardMode, Line, opens } from "./RowParts";
import { usePanelRows } from "./rows";
import { ByPageRows, ElementSeenOn } from "./SeenOn";
import { StepsUnder } from "./StepsUnder";

/**
 * The card of an entry; `under` — of a task: a row on its card's sunk level, no card of its own. The data item to
 * come, or one not on screen the waiting numbers stand under, is a «Checking…» card.
 */
export function EntryCard({
  entry,
  mode,
  under,
}: {
  entry: Entry;
  mode: CardMode;
  under?: string;
}) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { numbers, standIns } = usePanelRows();
  const mark = useMarkOf(entry.uid);
  const picked = pickedEntry(state.selection);
  const selected = picked === entry.uid;
  const n = numbers.get(entry.uid) ?? 0;
  const waitingFor = isChecking(entry) ? entry.uid : standIns.get(entry.uid)?.element;
  if (waitingFor) {
    return (
      <CheckingRow
        uid={entry.uid}
        n={n}
        selected={selected || picked === waitingFor}
        onSelect={() => actions.select(waitingFor)}
      />
    );
  }
  // An entry with an element (and a data item) is muted off screen; the others are always there.
  const live = !hasElement(entry) || onScreen(entry);
  const { main, sub } = headline(entry);
  const data = entry.kind === "data" ? entry : null;
  const oneVersion = isOneVersion(entry);
  const accepted = mark.verdict === "accepted";
  // A critical test item — a red edge and the word, accepted one by one (never by the section's «Accept N»)
  const critical = isCriticalTest(entry);
  const select = () => actions.select(entry.uid);
  // What acts is in one copy: the card that opens the selected item, else any card not selected.
  const acts = opens(mode) || !selected;
  const open = selected && opens(mode) && !!view;
  const body = (
    <>
      <CardHead
        n={n}
        tile={
          <ItemTile
            kind={entry.kind}
            glyph={oneVersion ? ONE_VERSION_GLYPH : undefined}
            className={data?.root.verdict === "noise" ? NOISE_TILE : undefined}
          />
        }
        title={
          <>
            {main}
            {oneVersion && <NoVerdictChip />}
            {critical && (
              <>
                {" "}
                <CriticalChip />
              </>
            )}
          </>
        }
        lines={
          <EntryLines
            entry={entry}
            mark={mark}
            // The open card says its lines below — the line under the name does not say them twice.
            sub={open && explainOf(entry).length ? "" : sub}
            live={live}
          />
        }
        muted={!live || accepted || !!entry.gone}
        current={selected}
        testId={under ? `under-task:${under}` : undefined}
        onSelect={select}
        mark={
          view && (
            <AcceptMark
              id={entry.uid}
              label={entry.label}
              mark={mark}
              // An API answer, the schema, a test: no page shows it — nothing to look at first.
              shown={!isOffPage(entry)}
              selected={selected}
              onSelect={select}
            />
          )
        }
      />
      {acts && <Thread id={entry.uid} className="mt-1.75" />}
      {open ? (
        <>
          <ItemDetail entry={entry} />
          {/* The comment box opens here, under the buttons, in the side panel. */}
          <CardComposer id={entry.uid} />
        </>
      ) : (
        // The pages of one change in the code, on a card that is not open too.
        isElement(entry) && (
          <>
            <ElementSeenOn entry={entry} />
            {/* The parting at a click is this field's — said on the row too. */}
            <CheckNote uid={entry.uid} />
          </>
        )
      )}
      {data && <DataEcho entry={data} />}
      <StepsUnder uids={[entry.uid]} />
      {acts && <RouteNote entry={entry} />}
    </>
  );
  if (under) {
    // A change inside a task's card: a row of its sunk level.
    return (
      <li data-testid={`item:${entry.uid}`} data-task={under} className="list-none">
        {body}
      </li>
    );
  }
  return (
    <Card
      data-testid={mode === "aside" ? `selected-item:${entry.uid}` : `item:${entry.uid}`}
      data-critical={critical ? "" : undefined}
      selected={selected}
      done={accepted && !selected}
      className={critical ? "border-l-3 border-l-kind-removed" : undefined}
    >
      {body}
    </Card>
  );
}

/**
 * The quiet lines under a card's title: what it is and the agent's word (a data item — «Root cause · file:line ·
 * component»), how a click gets to it when it is not on screen, what the round says of it (changed since accepted, to
 * recheck). The pages the item is on go here.
 */
export function EntryLines({
  entry,
  mark,
  sub,
  live,
}: {
  entry: Entry;
  mark: Mark;
  /** The line under the title (`headline`). */
  sub: string;
  /** On screen: no route to say. */
  live: boolean;
}) {
  const { state } = useCompare();
  const agent = mark.agent && <AgentWord state={mark.agent} fixed={mark.verdict === "fixed"} />;
  // «6 changes inside · 2 of 6 accepted» — the marks on its changes inside.
  const parts = partsIn(useReviewView(), entry);
  // One change in the code with another result on another page says so after its name.
  const line = [
    sub,
    parts ? partsAccepted(parts.accepted, parts.total) : "",
    isElement(entry) && differsByPage(entry) ? ONE_CHANGE.differs : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {entry.kind === "data" ? (
        <Line>
          {entry.gone ? GONE : <DataSub root={entry.root} />}
          {agent}
        </Line>
      ) : (
        (line || agent) && (
          <Line>
            <LookText text={line} />
            {line && agent && " · "}
            {agent}
          </Line>
        )
      )}
      {!live && !routeStatusOf(state.run, entry.uid) && entry.route && <RouteChip entry={entry} />}
      {live && state.hidden[entry.uid] !== undefined && !routeStatusOf(state.run, entry.uid) && (
        <HiddenChip words={state.hidden[entry.uid] ?? ""} />
      )}
      {live && state.inState[entry.uid] && state.hidden[entry.uid] === undefined && (
        <CardStates uid={entry.uid} words={state.inState[entry.uid] ?? ""} />
      )}
      <ChangedNote mark={mark} />
      <RecheckNote mark={mark} page={entry.page} />
    </>
  );
}

/**
 * The data
 * item to come, where it comes — its number (the one the highlight draws) and «Checking the page’s requests…»; the
 * conclusion takes this card's place. Nothing to accept yet: no mark, no actions.
 */
function CheckingRow({
  uid,
  n,
  selected,
  onSelect,
}: {
  uid: string;
  n: number;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <Card data-testid={`item:${uid}`} data-checking selected={selected}>
      <CardHead
        n={n}
        tile={<ItemTile kind="data" />}
        title={
          <span className="flex items-center gap-1.5 font-normal text-muted-foreground">
            {CHECKING_WORDS}
            <Loader2 aria-hidden className="size-3.25 shrink-0 animate-spin" />
          </span>
        }
        current={selected}
        onSelect={onSelect}
      />
    </Card>
  );
}

/**
 * What opens over an entry in front: the lens of an element — of several changed alike (`alike`), all of them —, the card of a
 * test; null — nothing does.
 */
export function LensOf({ entry, alike }: { entry: Entry; alike?: Group }) {
  if (alike) return <AlikeLensButton group={alike} />;
  if (hasLens(entry)) return <LensButton uid={entry.uid} />;
  return entry.kind === "test" ? <TestCardButton uid={entry.uid} /> : null;
}

/** The selected item opened: its own parts, then its buttons. */
function ItemDetail({ entry }: { entry: Entry }) {
  return <EntryDetail entry={entry} own />;
}

/**
 * What a difference shows when it is in front: the way of its number, the changes inside, where it comes from, its pages.
 * `own` — it is an item, with buttons of its own; inside an edit's card the buttons are the edit's. `made` — inside an edit's
 * card, the lines of a reworked element: those of the edit, and those that follow from several.
 */
export function EntryDetail({
  entry,
  own = false,
  made = null,
}: {
  entry: Entry;
  own?: boolean;
  made?: ReturnType<typeof linesOf>;
}) {
  const view = useReviewView();
  const parts = partsIn(view, entry);
  // With the «Comments» filter a lens element shows only the change its comment is about; the rest in one fold.
  const [allChanges, setAllChanges] = useState(false);
  // A reworked element with lines says them; its per-change rows are behind a toggle, closed.
  const [unfolded, setUnfolded] = useState<boolean | null>(null);
  const only = useItemFilter() === "remarks" && !allChanges;
  const on = (() => {
    const item = view?.byId.get(entry.uid);
    return item ? commentOn(item) : null;
  })();
  const changes = isElement(entry) && entry.kind === "reworked" ? (entry.item.children ?? []) : [];
  const shownChanges = only && on?.part ? changes.filter((c) => c.part === on.part?.id) : changes;
  const hiddenChanges = changes.length - shownChanges.length;
  // The data item to come: nothing to accept yet.
  if (isChecking(entry)) return null;
  const lines = made ? made.own : explainOf(entry);
  // With no line of its own, what it may be among is all the card has to say.
  const inside = unfolded ?? (!!made && !made.own.length);
  const toggle = (id: string, words: string) => (
    <button
      type="button"
      data-testid={id}
      aria-expanded={inside}
      className="mt-1.75 flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left text-meta text-muted-foreground"
      onClick={() => setUnfolded(!inside)}
    >
      {inside ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
      {words}
    </button>
  );
  return (
    <div data-item-detail>
      {lines.length > 0 && <ExplainLines lines={lines} className="mt-1.75" />}
      {made && !made.own.length && !made.shared.length && (
        <p data-no-own-lines className="m-0 mt-1.75 text-meta text-muted-foreground">
          {EXPLAIN.noneOwn}
        </p>
      )}
      {made && made.shared.length > 0 && (
        <div data-shared-lines>
          {toggle("shared-lines-toggle", EXPLAIN.shared(made.shared.length))}
          {inside && <ExplainLines lines={made.shared} className="mt-1.25 text-muted-foreground" />}
        </div>
      )}
      {!made &&
        lines.length > 0 &&
        changes.length > 0 &&
        toggle("changes-inside-toggle", EXPLAIN.inside(changes.length))}
      {!made && isElement(entry) && entry.kind === "reworked" && (lines.length === 0 || inside) && (
        <ChangeList
          changes={shownChanges}
          className="mt-1.75"
          // Each change's mark, as the lens's row has it (the lens is where it is said).
          mark={(c) =>
            parts &&
            c.part && (
              <ItemMark
                state={parts.marks.get(c.part) === "accepted" ? "accepted" : "unseen"}
                label={`${c.label}: ${parts.marks.get(c.part) === "accepted" ? MARK_WORD.accepted : MARK_WORD.unseen}`}
              />
            )
          }
        />
      )}
      {hiddenChanges > 0 && (
        <button
          type="button"
          data-testid="uncommented-changes"
          className="mt-1 cursor-pointer text-meta text-muted-foreground underline decoration-border underline-offset-3"
          onClick={() => setAllChanges(true)}
        >
          {RETURN_LIST.others(hiddenChanges)}
        </button>
      )}
      {isElement(entry) && entry.item.repeat?.values && (
        <FoldRows rows={entry.item.repeat.values} oneEdit={entry.item.repeat.oneEdit === true} />
      )}
      {entry.kind === "data" ? (
        <DataDetail entry={entry} own={own} />
      ) : isOneVersion(entry) ? (
        <OneVersionCard entry={entry} />
      ) : entry.kind === "no-change" ? (
        <p data-no-change className="mt-1.75 mb-0 text-meta text-muted-foreground">
          {NO_CHANGE.card}
        </p>
      ) : entry.kind === "test" ? (
        <BaseTestBody entry={entry} />
      ) : isOffPage(entry) ? (
        <BackendProps entry={entry} />
      ) : (
        <Origin uid={entry.uid} />
      )}
      {/* One change with another result on each page — a row per page, the one on screen
          in the text's weight; then the pages, then the buttons. */}
      {isElement(entry) && differsByPage(entry) && <ByPageRows entry={entry} />}
      {isElement(entry) && <ElementSeenOn entry={entry} />}
      {isElement(entry) && <CheckNote uid={entry.uid} />}
      {/* A data item's buttons are its card's own row (`DataDetail`). */}
      {!own ? null : entry.kind === "no-change" ? (
        <NoChangeActions id={entry.uid} scenario={entry.scenario} />
      ) : (
        entry.kind !== "data" && <ItemActions id={entry.uid} lens={<LensOf entry={entry} />} />
      )}
      {entry.kind === "data" && <NoiseButton root={entry.root} />}
    </div>
  );
}

/**
 * «Lens Z» of a reworked item on screen: it opens the lens of this card's element (its entry's uid), the key from the keys' table, and closes it when that lens is open. The row of buttons
 * gets it ready-made.
 */
function LensButton({ uid }: { uid: string }) {
  const { state, actions } = useCompare();
  // A second press closes the lens it opened, as Z does: opening it again only redraws it and the screen blinks.
  const open = state.lensSubject?.kind === "item" && state.lensSubject.uid === uid;
  // The hint «Press Z to open the lens» may stop an opening click once per branch (key-hint.ts); a closing one acts.
  const anchor = useId();
  const held = useHeldHere(anchor);
  return (
    <HintAt anchor={anchor}>
      <Button
        variant="soft"
        size="22"
        aria-keyshortcuts={capOf("lens")}
        aria-pressed={open}
        className={cn(held && POINTED)}
        onClick={(e) =>
          open
            ? openLens(actions, null)
            : press("lens", anchor, () => openLens(actions, uid), e.detail > 0)
        }
      >
        <Search />
        {LENS_WORDS.button}
        <Kbd variant="quiet" aria-hidden>
          {capOf("lens")}
        </Kbd>
      </Button>
    </HintAt>
  );
}

/** «Lens Z» over the elements one edit changed alike: the pattern, and what each of them has of its own. */
function AlikeLensButton({ group }: { group: Group }) {
  const { state, actions } = useCompare();
  const open = state.lensSubject?.kind === "group" && state.lensSubject.key === group.key;
  return (
    <Button
      variant="soft"
      size="22"
      aria-keyshortcuts={capOf("lens")}
      aria-pressed={open}
      data-testid="alike-lens"
      onClick={() => openGroupLens(actions, open ? null : group.key)}
    >
      <Search />
      {LENS_WORDS.button}
      <Kbd variant="quiet" aria-hidden>
        {capOf("lens")}
      </Kbd>
    </Button>
  );
}

/** «Card Z» of a test item: card B over the canvas (the key is the lens's). */
function TestCardButton({ uid }: { uid: string }) {
  const { actions } = useCompare();
  return (
    <Button
      variant="soft"
      size="22"
      aria-keyshortcuts={capOf("lens")}
      data-testid="test-card-open"
      onClick={() => actions.openTestCard(uid)}
    >
      <Search />
      {TEST_CARD_WORD}
      <Kbd variant="quiet" aria-hidden>
        {capOf("lens")}
      </Kbd>
    </Button>
  );
}

/**
 * On screen but hidden in both versions (a closed tab, a popover): the clicks that open it, which picking the item plays —
 * or that nothing known opens it. A change only a state shows has its switch instead (`CardStates`).
 */
function HiddenChip({ words }: { words: string }) {
  return (
    <span
      data-testid="hidden-way"
      className="mt-1 inline-flex max-w-full items-center truncate rounded-full px-1.75 text-caption leading-chip text-muted-foreground ring-1 ring-border ring-inset"
    >
      {words ? HIDDEN.way(words) : HIDDEN.none}
    </span>
  );
}

/** Not on screen: how a click gets there — by address, or by replaying the steps. */
function RouteChip({ entry }: { entry: Entry }) {
  const r = entry.route;
  const rest = r ? r.steps.length - (r.jump?.from ?? 1) : 0;
  const byAddress = !!r && rest <= 0;
  return (
    <span
      className={cn(
        "mt-1 inline-flex max-w-full items-center truncate rounded-full px-1.75 text-caption leading-chip text-muted-foreground",
        byAddress ? "border border-dashed" : "ring-1 ring-border ring-inset",
      )}
    >
      {byAddress
        ? `↗ by URL · ${r?.jump?.path ?? entry.page}`
        : `↪ ${rest} ${plural(rest, "step", "steps")}`}
    </span>
  );
}
