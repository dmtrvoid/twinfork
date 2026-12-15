// «Earlier states»: the items of in-memory states the person left without a verdict
// or a remark (`Entry.left`, list.ts `markLeft`). No row of the list, no J / K, but each holds the merge: a card under the
// list with what changed, where, «✓ Accept» and «Drop». «Go there» (its route: the state is on screen again and its items
// are back on the list) stays from the decision, as does «Drop» of a state of several items and «Drop all». An item last
// seen in an earlier round says so.
import { useContext, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { type Alike, alikeEarlier } from "../../../../compare/earlier-alike.js";
import { acceptCalls } from "../../../../compare/groups.js";
import { type Entry, type EntryGroup, groupEntries, isElement } from "../../../../compare/list.js";
import { doneInOne } from "../../../../compare/step-cause.js";
import { describeSubject } from "../../../../review/subject.js";
import { pathname } from "../../../../text/address.js";
import { EARLIER } from "../../../../text/review-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../../text/unavailable-words.js";
import { otherSide } from "../../../../types.js";
import { decides } from "../fresh-press";
import { headline } from "../headline";
import { ItemTile } from "../ItemTile";
import { useCanAccept, useCanDecide, useCompare } from "../model";
import { ActionError, useSayEach } from "../review/ItemActions";
import { markIn, openIn, type ReviewView, useReviewView } from "../review/state";
import { ItemFilterContext } from "./item-filter";
import { RouteNote } from "./RouteNote";
import { usePanelRows } from "./rows";

/** States shown before «+ N more states». */
const FIRST = 5;

/** A left state: its group, and the round its items were last seen in when that is earlier than the going one. */
type EarlierState = EntryGroup & { round?: number };

function statesOf(earlier: Entry[], view: ReviewView | null): EarlierState[] {
  const now = view?.round ?? 1;
  return groupEntries(earlier).map((g) => {
    const last = Math.max(...g.entries.map((e) => view?.byId.get(e.uid)?.seenIn ?? now));
    return last < now ? { ...g, round: last } : g;
  });
}

/** «Dialog “Details”, round 1»: the frame's line under an item, and the head of a state of several. */
const placeOf = (s: EarlierState): string =>
  s.round === undefined ? (s.state ?? "") : `${s.state}, ${EARLIER.round(s.round)}`;

/** What the item is about, in one line, when its head does not say it; null — it does («was → now»). */
function whatOf(entry: Entry): string | null {
  if (isElement(entry) && describeSubject(entry).change) return null;
  if (doneInOne(entry)) return `${entry.detail}. ${EARLIER.step(otherSide(entry.side))}`;
  return entry.detail || null;
}

export function EarlierItem({ entry, place }: { entry: Entry; place: string | null }) {
  const { actions } = useCompare();
  const view = useReviewView();
  const can = useCanDecide();
  const accepts = useCanAccept();
  const what = whatOf(entry);
  return (
    <div data-earlier-item={entry.uid} className="mt-1.5 rounded-md border px-2 py-1.5">
      <div className="flex items-center gap-1.5 text-ui font-medium">
        <ItemTile kind={entry.kind} />
        <span className="min-w-0 truncate" title={entry.label}>
          {headline(entry).main}
        </span>
      </div>
      {place && (
        <div className="mt-0.5 truncate text-meta text-muted-foreground" title={place}>
          {place}
        </div>
      )}
      {what && (
        <div data-testid="earlier-what" className="mt-0.5 text-meta">
          {what}
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-1">
        {view && can && (
          <Button
            size="22"
            variant="soft"
            disabled={!accepts}
            title={accepts ? undefined : PAUSED_ACCEPT_HINT}
            {...decides(`accept:${entry.uid}`)}
            onClick={() => actions.say(entry.uid, { type: "accept" })}
          >
            {EARLIER.accept}
          </Button>
        )}
        <Button size="22" variant="soft" onClick={() => actions.dropLeft([entry.uid])}>
          {EARLIER.drop}
        </Button>
        <span className="flex-1" />
        <Button size="22" variant="ghost" onClick={() => actions.select(entry.uid)}>
          {EARLIER.goThere}
        </Button>
      </div>
      <RouteNote entry={entry} />
    </div>
  );
}

/**
 * The items that are the edit of an item of the list once more — one line,
 * «× 13», accepted with that item, opened by «Show 13» into their cards. The count keeps every one of them.
 */
function AlikeItems({ group, number }: { group: Alike; number: number }) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const can = useCanDecide();
  const { sayEach, busy, error, accepts, held } = useSayEach();
  const [open, setOpen] = useState(false);
  const n = group.left.length;
  const uids = group.left.map((e) => e.uid);
  const accepted = markIn(view, group.as.uid).verdict === "accepted";
  // The item of the list with them, unless the person already decided on it: a remark there is not taken back by this.
  const with_ = openIn(view, [group.as.uid]);
  const head = state.entries.find((e) => e.uid === group.as.uid) ?? group.as;
  return (
    <li data-testid="earlier-alike" data-as={group.as.uid} className="mt-1.5">
      <div className="rounded-md border px-2 py-1.5">
        <div className="flex items-center gap-1.5 text-ui font-medium">
          <ItemTile kind={head.kind} />
          <span className="min-w-0 truncate" title={head.label}>
            {headline(head).main}
          </span>
          <span className="shrink-0 font-normal text-muted-foreground tabular-nums">
            {EARLIER.times(n)}
          </span>
        </div>
        <div className="mt-0.5 text-meta text-muted-foreground">
          {EARLIER.alike(number, accepted)}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {view && can && (
            <Button
              size="22"
              variant="pri"
              disabled={busy || !accepts}
              title={held}
              {...decides(`accept:${[...with_, ...uids].join(",")}`)}
              onClick={() => void sayEach(acceptCalls([...with_, ...uids]))}
            >
              {with_.length ? EARLIER.acceptWith(number) : EARLIER.acceptAll(n)}
            </Button>
          )}
          <Button size="22" variant="soft" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? EARLIER.hide : EARLIER.show(n)}
          </Button>
          <Button size="22" variant="soft" onClick={() => actions.dropLeft(uids)}>
            {EARLIER.drop}
          </Button>
        </div>
        <ActionError error={error} />
      </div>
      {open &&
        statesOf(group.left, view).map((s) =>
          s.entries.map((e) => <EarlierItem key={e.uid} entry={e} place={placeOf(s)} />),
        )}
    </li>
  );
}

export function EarlierStates() {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { earlier: left, groupOf, rows, numbers } = usePanelRows();
  // «Decide»: a member of a group is in its group's card, not here a second time.
  const decide = useContext(ItemFilterContext) === "unseen";
  const earlier = useMemo(
    () => (decide ? left.filter((e) => !groupOf.has(e.uid)) : left),
    [decide, left, groupOf],
  );
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const alike = useMemo(
    () =>
      alikeEarlier(
        earlier,
        rows.flatMap((r) => ("entry" in r ? [r.entry] : [])),
      ),
    [earlier, rows],
  );
  const states = useMemo(() => {
    const said = new Set(alike.flatMap((g) => g.left.map((e) => e.uid)));
    return statesOf(
      earlier.filter((e) => !said.has(e.uid)),
      view,
    );
  }, [earlier, alike, view]);
  if (!earlier.length) return null;
  const thisPage = earlier.every((e) => pathname(e.page) === pathname(state.path));
  const shown = all ? states : states.slice(0, FIRST);
  const rest = all ? [] : states.slice(FIRST);
  const drop = (es: readonly Entry[]) => actions.dropLeft(es.map((e) => e.uid));
  return (
    <section data-testid="earlier-states" className="mx-1 mt-2.5 border-t px-1 pt-1.5 pb-1">
      <div className="flex items-center gap-1.5 text-ui">
        <button
          type="button"
          aria-expanded={open}
          className="flex cursor-pointer items-center gap-1 font-medium"
          onClick={() => setOpen((o) => !o)}
        >
          <span aria-hidden className="w-3 text-muted-foreground">
            {open ? "▾" : "▸"}
          </span>
          {`${EARLIER.title} · ${earlier.length}`}
        </button>
        <span className="flex-1" />
        <Button size="22" variant="ghost" onClick={() => drop(earlier)}>
          {EARLIER.dropAll}
        </Button>
      </div>
      {open && <p className="mt-0.5 text-meta text-muted-foreground">{EARLIER.what(thisPage)}</p>}
      {open && (
        <ul className="m-0 list-none p-0">
          {alike.map((g) => (
            <AlikeItems key={g.as.uid} group={g} number={numbers.get(g.as.uid) ?? 0} />
          ))}
          {shown.map((s) => {
            const many = s.entries.length > 1;
            return (
              <li key={`${s.page}|${s.state}`} data-earlier-state={s.state} className="mt-1">
                {many && (
                  <div className="flex items-center gap-1.5 text-meta text-muted-foreground">
                    <span className="min-w-0 truncate" title={`${s.page} · ${s.state}`}>
                      {placeOf(s)}
                    </span>
                    <span className="shrink-0 tabular-nums">{s.entries.length}</span>
                    <span className="flex-1" />
                    <Button size="22" variant="ghost" onClick={() => drop(s.entries)}>
                      {EARLIER.drop}
                    </Button>
                  </div>
                )}
                {s.entries.map((e) => (
                  <EarlierItem key={e.uid} entry={e} place={many ? null : placeOf(s)} />
                ))}
              </li>
            );
          })}
        </ul>
      )}
      {open && rest.length > 0 && (
        <button
          type="button"
          className="mt-1.5 w-full border-t py-1 text-left text-meta text-muted-foreground hover:text-foreground"
          onClick={() => setAll(true)}
        >
          {EARLIER.more(
            rest.length,
            rest.reduce((n, s) => n + s.entries.length, 0),
          )}
        </button>
      )}
      {open && <p className="mt-1.5 text-meta text-muted-foreground">{EARLIER.dropNote}</p>}
    </section>
  );
}
