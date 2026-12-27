// A group of items as one card — one change of a repeated
// element. Its name and count with «Accept all N» for the open ones; what happened, where, how far along, how many are on
// screen; its members as chips — on screen (framed on the page) or elsewhere (a click goes there). A click on the card
// chooses the group (decide.ts): its elements stay framed and the page brings them in. «⋯» holds «Show items» (the
// members' own cards) and «Something wrong…»: a rule for the whole group and the items it is wrong for. Each
// member keeps its own card, accept, comment and undo; a member with a comment is not accepted by the card (`tally`); an
// exception is an ordinary remark of its item that carries the group's rule (`RemarkGroup`).
import { Search } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import {
  exceptionPlan,
  type Group,
  groupLabel,
  groupTitle,
  groupWhat,
  memberChip,
} from "../../../../compare/groups.js";
import { capOf } from "../../../../compare/keytable.js";
import { type Entry, isElement } from "../../../../compare/list.js";
import { groupLines } from "../../../../compare/rework-words.js";
import { pickedEntry } from "../../../../compare/rows.js";
import { EXPLAIN } from "../../../../text/explain-words.js";
import { GROUP } from "../../../../text/group-words.js";
import { GROUP_LENS_WORDS } from "../../../../text/lens-words.js";
import { LEFT } from "../../../../text/pile-words.js";
import { groupHasLens } from "../auto-lens";
import { ExplainLines } from "../ExplainLines";
import { decides } from "../fresh-press";
import { ItemTile } from "../ItemTile";
import { openGroupLens } from "../lens-view";
import { useCompare } from "../model";
import { useGroupSay } from "../review/ItemActions";
import { markIn, useReviewView } from "../review/state";
import { chooseGroup } from "./decide";
import { usePanelRows } from "./rows";
import { StepsUnder } from "./StepsUnder";

/** Lines of a group shown before «+ K more». */
const LINES = 5;

/** Chips shown before «+ N». */
const CHIPS = 8;

/** A member is on screen: found on the page as it is now, not in a state the person left. */
const onScreen = (e: Entry | undefined) => !!e && !e.left && "live" in e && e.live === true;

export function GroupBar({
  group,
  entries,
  members,
  open = false,
  onToggle,
  onPoint,
  chosen = false,
  onChoose,
  onChip,
  onChipPoint,
}: {
  group: Group;
  entries: readonly Entry[];
  /** «Decide»: the members' own cards, shown under the card when it is open («Show items»). */
  members?: ReactNode;
  open?: boolean;
  onToggle?: () => void;
  /** The pointer came onto the card (true) or left it: the page frames the group's elements (`pointGroup`). */
  onPoint?: (on: boolean) => void;
  /** The group is the one chosen (decide.ts): the card is ringed. */
  chosen?: boolean;
  onChoose?: () => void;
  /** A member's chip: go to that item (its page, its state). */
  onChip?: (uid: string) => void;
  /** The pointer came onto a member's chip (its uid) or left it (null): the page lights that member's frame. */
  onChipPoint?: (uid: string | null) => void;
}) {
  const view = useReviewView();
  const { state, actions } = useCompare();
  // The member selected (on its own, or inside the group's lens) — its chip says so; the card stays as it is.
  const selectedUid = pickedEntry(state.selection);
  // The group's lens open on its exemplar: «Lens» closes it. Gone into a member, «Lens» brings the exemplar back.
  const lensOpen =
    state.lensSubject?.kind === "group" &&
    state.lensSubject.key === group.key &&
    (state.lensGroup?.exemplar == null || state.lensSubject.big === state.lensGroup.exemplar);
  // A chip of a member on screen carries the member's number — the number its frame has on the page.
  const { numbers } = usePanelRows();
  const {
    sayEach,
    busy,
    error,
    can,
    accepts,
    held,
    accept,
    undo,
    open: toAccept,
    left,
    taken,
  } = useGroupSay(group.members);
  const [wrong, setWrong] = useState(false);
  const [rule, setRule] = useState("");
  const [allChips, setAllChips] = useState(false);
  // The members the person ticked as exceptions, each with what it needs (an empty text is still ticked).
  const [said, setSaid] = useState<Record<string, string>>({});
  const byUid = useMemo(() => new Map(entries.map((e) => [e.uid, e])), [entries]);
  if (!view) return null;
  const plan = exceptionPlan(
    group,
    groupLabel(group, entries),
    (uid) => markIn(view, uid).verdict,
    rule,
    said,
  );
  const { tally: t, candidates, ticked, rest } = plan;
  const title = groupTitle(group, entries);
  const members0 = group.members.flatMap((uid) => byUid.get(uid) ?? []);
  const first = members0[0];
  // What the members say alike — one line each, for the groups of reworked elements.
  const explained = members0.map((e) => (isElement(e) ? (e.item.explain ?? []) : []));
  const lines = explained.some((l) => l.length) ? groupLines(explained) : [];
  const here = members0.filter(onScreen).length;
  const what = groupWhat(group, entries);
  const shown = allChips ? members0 : members0.slice(0, CHIPS);
  const label = (uid: string) => byUid.get(uid)?.label ?? uid;
  const tick = (uid: string, on: boolean) => {
    const { [uid]: _, ...others } = said;
    setSaid(on ? { ...others, [uid]: "" } : others);
  };
  const sendBack = async () => {
    if (!(await sayEach(plan.calls))) return;
    setWrong(false);
    setRule("");
    setSaid({});
  };
  // A click on the card chooses the group; one on its buttons, chips, menu or form is theirs.
  const choose = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button, a, input, textarea, label, [role=menuitem]"))
      return;
    onChoose?.();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click chooses the group; J / K do it from the keyboard
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard's way is J / K (decide.ts), not a focus on the card
    <div
      data-testid={`group-bar:${group.key}`}
      data-group-size={t.size}
      data-chosen={chosen || undefined}
      onMouseEnter={() => onPoint?.(true)}
      onMouseLeave={() => onPoint?.(false)}
      onClick={choose}
      className={cn(
        "cursor-pointer rounded-md border border-border bg-card px-2 py-1.5 text-meta text-muted-foreground",
        chosen && "border-accent-foreground/60 ring-2 ring-ring/40",
      )}
    >
      <div className="flex items-center gap-1.5">
        <ItemTile kind={first?.kind ?? "changed"} />
        <span className="min-w-0 flex-1 truncate text-ui font-medium text-foreground" title={title}>
          {title}
        </span>
        {can && toAccept.length > 0 && (
          <Button
            variant="soft"
            size="22"
            disabled={busy || !accepts}
            title={held}
            {...decides(`group-accept:${group.key}:${toAccept.length}`)}
            onClick={() => void accept()}
          >
            {GROUP.accept(toAccept.length)}
          </Button>
        )}
        {left > 0 && <span className="shrink-0">{LEFT.toShow(left)}</span>}
        {groupHasLens(group, entries) && (
          <Button
            variant="soft"
            size="22"
            aria-keyshortcuts={capOf("lens")}
            aria-pressed={lensOpen}
            onClick={() => {
              // A second press closes the group's lens, as Z does (opening it again only redraws it and the screen blinks).
              if (lensOpen) return openGroupLens(actions, null);
              // The group's lens is the chosen group's: chosen, the automatic lens keeps it (it closes a lens on anything else).
              chooseGroup(group.key, state, actions);
              openGroupLens(actions, group.key);
            }}
          >
            <Search />
            {GROUP_LENS_WORDS.button}
            <Kbd variant="quiet" aria-hidden>
              {capOf("lens")}
            </Kbd>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="22" aria-label={GROUP.more}>
              ⋯
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {members && onToggle && (
              <DropdownMenuItem onSelect={onToggle}>
                {open ? GROUP.hideItems : GROUP.showItems}
              </DropdownMenuItem>
            )}
            {candidates.length > 0 && (
              <DropdownMenuItem onSelect={() => setWrong(true)}>{GROUP.wrong}</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 pl-5">
        <span className="h-1 w-8 shrink-0 overflow-hidden rounded-full bg-sunk" aria-hidden>
          <span
            className="block h-full bg-state-done"
            style={{ width: `${t.size ? (t.accepted / t.size) * 100 : 0}%` }}
          />
        </span>
        <span className="shrink-0 tabular-nums">
          {GROUP.count(t.accepted, t.size)}
          {t.remarks > 0 && ` · ${GROUP.remarks(t.remarks)}`}
        </span>
        {can && taken.length > 0 && (
          <Button
            variant="soft"
            size="22"
            className="h-4.5 px-1.5 text-meta"
            disabled={busy}
            data-testid={`group-undo:${group.key}`}
            {...decides(`group-undo:${group.key}:${taken.length}`)}
            title={GROUP.undoName(taken.length, title)}
            onClick={() => void undo()}
          >
            {GROUP.undo(taken.length)}
          </Button>
        )}
        <span className="min-w-0">
          {[...what, ...(here ? [GROUP.onScreen(here, t.size)] : [])].join(" · ")}
        </span>
      </div>
      {lines.length > 0 && (
        <div className="mt-1 pl-5">
          <ExplainLines lines={lines.slice(0, LINES)} members={members0.length} />
          {lines.length > LINES && (
            <div className="mt-1 pl-4.75" data-group-lines-more>
              {EXPLAIN.more(lines.length - LINES)}
            </div>
          )}
        </div>
      )}
      {/* The steps done in one version that stand under the group's elements, accepted with them. */}
      <div className="pl-5">
        <StepsUnder uids={group.members} />
      </div>
      <div className="mt-1 flex flex-wrap gap-1 pl-5" data-group-chips>
        {shown.map((e) => {
          const n = onScreen(e) ? numbers.get(e.uid) : undefined;
          const picked = e.uid === selectedUid;
          return (
            <button
              key={e.uid}
              type="button"
              data-chip={onScreen(e) ? "here" : "away"}
              data-selected={picked || undefined}
              aria-current={picked || undefined}
              title={e.label}
              onClick={() => onChip?.(e.uid)}
              onMouseEnter={() => onChipPoint?.(e.uid)}
              onMouseLeave={() => onChipPoint?.(null)}
              className={cn(
                "max-w-full truncate rounded-sm px-1.5 text-caption",
                onScreen(e)
                  ? "bg-accent text-accent-foreground ring-1 ring-ring/50"
                  : "bg-sunk text-muted-foreground ring-1 ring-border",
                picked && "ring-2 ring-primary",
              )}
            >
              {n !== undefined && (
                <b className="mr-1 font-semibold opacity-75" data-chip-n>
                  {n}
                </b>
              )}
              {memberChip(group, e)}
              {!onScreen(e) && <span aria-hidden> ↗</span>}
            </button>
          );
        })}
        {members0.length > shown.length && (
          <button
            type="button"
            onClick={() => setAllChips(true)}
            className="rounded-sm bg-sunk px-1.5 text-caption text-muted-foreground ring-1 ring-border"
          >
            + {members0.length - shown.length}
          </button>
        )}
      </div>
      {error && <div className="mt-1 pl-5 font-medium text-danger">{error}</div>}
      {wrong && (
        <div data-group-wrong className="mt-1 flex flex-col gap-1.5 rounded-md bg-sunk p-2">
          <label className="flex flex-col gap-0.5 text-foreground">
            <span className="text-caption text-muted-foreground">{GROUP.rule}</span>
            <textarea
              aria-label={GROUP.rule}
              className="min-h-9 rounded-sm border border-border bg-background p-1 text-ui"
              placeholder={GROUP.rulePlaceholder}
              value={rule}
              onChange={(e) => setRule(e.target.value)}
            />
          </label>
          <span>{GROUP.pick}</span>
          <ul className="m-0 flex max-h-48 list-none flex-col gap-1 overflow-y-auto p-0">
            {candidates.map((uid) => (
              <li key={uid} className="flex flex-col gap-0.5">
                <label className="flex items-center gap-1.5 text-foreground">
                  <input
                    type="checkbox"
                    checked={said[uid] !== undefined}
                    onChange={(e) => tick(uid, e.target.checked)}
                  />
                  <span className="truncate" title={label(uid)}>
                    {label(uid)}
                  </span>
                </label>
                {said[uid] !== undefined && (
                  <textarea
                    aria-label={`${GROUP.exception}: ${label(uid)}`}
                    className="ml-5 min-h-7 rounded-sm border border-border bg-background p-1 text-ui"
                    placeholder={GROUP.exception}
                    value={said[uid]}
                    onChange={(e) => setSaid({ ...said, [uid]: e.target.value })}
                  />
                )}
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <Button
              variant="soft"
              size="22"
              disabled={busy || !plan.ready}
              onClick={() => void sendBack()}
            >
              {GROUP.send(rest.length, ticked.length)}
            </Button>
            <Button variant="ghost" size="22" onClick={() => setWrong(false)}>
              {GROUP.cancel}
            </Button>
          </div>
        </div>
      )}
      {members && open && (
        <ul data-group-members className="m-0 mt-1.5 flex list-none flex-col gap-1.25 p-0">
          {members}
        </ul>
      )}
    </div>
  );
}
