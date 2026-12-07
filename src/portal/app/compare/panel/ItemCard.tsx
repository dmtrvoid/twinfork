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
  pagesOf,
} from "../../../../compare/list.js";
import { pickedEntry } from "../../../../compare/rows.js";
import { GONE } from "../../../../review/subject.js";
import { TEST_CARD_WORD } from "../../../../text/basetests-words.js";
import { CHECKING_WORDS } from "../../../../text/data-words.js";
import { EXPLAIN } from "../../../../text/explain-words.js";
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
import { openLens } from "../lens-view";
import { type CompareState, useCompare } from "../model";
import { commentOn } from "../review/comment-on";
import { ACTS, ItemActions, NoChangeActions } from "../review/ItemActions";
import { HintAt, useHeldHere } from "../review/KeyHint";
import { AgentWord, ChangedNote, RecheckNote, StateMark } from "../review/marks";
import { POINTED } from "../review/pointed";
import { type Mark, markIn, partsIn, useMarkOf, useReviewView } from "../review/state";
import { Thread } from "../review/Thread";
import { BaseTestBody, CriticalChip } from "./BaseTests";
import { CheckNote } from "./CheckNote";
import { DataDetail, DataEcho, DataSub } from "./DataItem";
import { FoldRows } from "./FoldRows";
import { useItemFilter } from "./item-filter";
import { NOISE_TILE, NoiseButton } from "./NoisyFields";
import { isOneVersion, NoVerdictChip, ONE_VERSION_GLYPH, OneVersionCard } from "./OneVersion";
import { BackendProps, Origin } from "./Origin";
import { Card, CardHead, type CardMode, Line, opens } from "./RowParts";
import { usePanelRows } from "./rows";
import { ByPageRows, ElementSeenOn } from "./SeenOn";
import { StepsUnder } from "./StepsUnder";
import { TaskRow } from "./TaskRow";

/** The route status shown at an entry: the run's, while that entry is its goal. */
function routeStatusOf(run: CompareState["run"], uid: string) {
  return run?.goal.kind === "entry" && run.goal.uid === uid ? run.status : null;
}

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
        mark={view && <StateMark label={entry.label} mark={mark} onClick={select} />}
      />
      {acts && <Thread id={entry.uid} className="mt-1.75" />}
      {open ? (
        <ItemDetail entry={entry} />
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
            {line}
            {line && agent && " · "}
            {agent}
          </Line>
        )
      )}
      {!live && !routeStatusOf(state.run, entry.uid) && entry.route && <RouteChip entry={entry} />}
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

/** The selected item opened: its own parts, then its buttons. */
function ItemDetail({ entry }: { entry: Entry }) {
  const view = useReviewView();
  const parts = partsIn(view, entry);
  // With the «Comments» filter a lens element shows only the change its comment is about; the rest in one fold.
  const [allChanges, setAllChanges] = useState(false);
  // A reworked element with lines says them; its per-change rows are behind a toggle, closed.
  const [inside, setInside] = useState(false);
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
  const lines = explainOf(entry);
  return (
    <div data-item-detail>
      {lines.length > 0 && <ExplainLines lines={lines} className="mt-1.75" />}
      {lines.length > 0 && changes.length > 0 && (
        <button
          type="button"
          data-testid="changes-inside-toggle"
          aria-expanded={inside}
          className="mt-1.75 flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-meta text-muted-foreground"
          onClick={() => setInside(!inside)}
        >
          {inside ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          {EXPLAIN.inside(changes.length)}
        </button>
      )}
      {isElement(entry) && entry.kind === "reworked" && (lines.length === 0 || inside) && (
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
        <DataDetail entry={entry} />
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
      {entry.kind === "no-change" ? (
        <NoChangeActions id={entry.uid} scenario={entry.scenario} />
      ) : (
        entry.kind !== "data" && (
          <ItemActions
            id={entry.uid}
            pages={isElement(entry) ? pagesOf(entry).length : 1}
            lens={
              hasLens(entry) ? (
                <LensButton uid={entry.uid} />
              ) : (
                entry.kind === "test" && <TestCardButton uid={entry.uid} />
              )
            }
          />
        )
      )}
      {entry.kind === "data" && <NoiseButton root={entry.root} />}
    </div>
  );
}

/**
 * The selected item beside the list (from 768 px up): its card — an entry's or a task's — the
 * panel's selected row; nothing selected — how to pick one.
 */
export function SelectedCard() {
  const { picked } = usePanelRows();
  const view = useReviewView();
  if (picked && "entry" in picked)
    return (
      <ul className="m-0 p-1.5" data-selected-card>
        <EntryCard entry={picked.entry} mode="aside" />
      </ul>
    );
  if (picked)
    return (
      <ul className="m-0 p-1.5" data-selected-card>
        <TaskRow
          view={picked.task}
          n={picked.n}
          mark={markIn(view, picked.task.uid)}
          selected
          mode="aside"
          review={!!view}
        />
      </ul>
    );
  return (
    <p className="px-3 py-3 text-ui text-muted-foreground">Pick an item on the left — or J / K.</p>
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

/** A route on its way, or where it stopped and why — under the entry it was going to. */
function RouteNote({ entry }: { entry: Entry }) {
  const { state, actions } = useCompare();
  const st = routeStatusOf(state.run, entry.uid);
  if (!st || st.state === "done") return null;
  if (st.state === "running") {
    const share = st.of ? Math.round((st.step / st.of) * 100) : 0;
    return (
      <span
        className="mt-1.75 flex items-center gap-2 text-meta text-foreground"
        data-route="running"
      >
        {st.phase === "login"
          ? "Going to the item · logging in…"
          : `Going to the item · step ${st.step + 1} of ${st.of}`}
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-sunk ring-1 ring-border ring-inset">
          <span
            className="block h-full bg-foreground"
            style={{ width: `${Math.max(8, share)}%` }}
          />
        </span>
      </span>
    );
  }
  return (
    <span
      className="mt-1.75 block rounded-lg bg-sunk px-2 py-1.5 text-meta ring-1 ring-border ring-inset"
      data-route="stopped"
    >
      <span className="block font-medium">
        {st.at >= st.of
          ? "Route done, item not there"
          : `Route stopped at step ${st.at + 1} of ${st.of}`}
      </span>
      <span className="my-1 block space-y-0.5">
        {st.steps.map((text, k) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: steps are positional
            key={k}
            className={cn(
              "flex gap-1.5",
              k === st.at && "font-medium",
              k > st.at && "text-muted-foreground",
            )}
          >
            <span className="w-3 shrink-0 text-center">
              {k < st.at ? "✓" : k === st.at ? "✕" : "·"}
            </span>
            {k === st.at ? `${text} — ${sideLabel(st.side)}` : text}
          </span>
        ))}
      </span>
      <span className="block text-muted-foreground">{st.detail}</span>
      <span className={ACTS}>
        <Button size="22" variant="pri" onClick={() => actions.select(entry.uid)}>
          Retry
        </Button>
        <Button size="22" variant="ghost" onClick={() => actions.dismissRoute(entry.uid)}>
          Stay here
        </Button>
      </span>
    </span>
  );
}

const sideLabel = (side: "base" | "branch" | "both") =>
  side === "both" ? "in both versions" : `in ${side}`;
