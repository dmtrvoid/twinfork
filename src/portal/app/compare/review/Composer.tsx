// The composer: the one
// place a remark, a question or an objection is written — inside the selected item's card in the side panel, at the
// foot of the review panel for the whole branch, in the open lens — instead of the item's and the objection's sheets. Folded (the default) it is a line — «Comment on the selected item…  C  [Send back to agent ↑]»;
// C (or `actions.comment` / `actions.object` from a row, a mark, «Object») unfolds it on that item, Esc folds it, ⌘↵
// saves. Under the text it says what goes to the agent; an objection has the chip with both numbers, «You claim»,
// «Save objection» on without a word; a refusal is a red line, the text stays. The line: 32 high, radius 10, lifted.
//
// Which item: the last ask (`state.composer`), else the selected one; the box follows the selection while nothing is
// typed — typed words stay with the item their chip names. Whether it is open is the folds' (`composer`). The
// item's thread is its card's, not the box's.
import { ArrowUp } from "lucide-react";
import {
  createContext,
  type KeyboardEvent,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { capOf } from "../../../../compare/keytable.js";
import { isQuestion } from "../../../../review/notes.js";
import {
  describeSubject,
  isEntry,
  objectionSends,
  type Piece,
} from "../../../../review/subject.js";
import { effectAt, objectionAt, taskText, verdictOf } from "../../../../review/thread.js";
import type { EffectRef, ReviewItem, SayInput, Subject } from "../../../../review/types.js";
import { BRANCH_UID } from "../../../../review/uid.js";
import {
  ASKED,
  COMPOSER,
  conflictLine,
  DECISION,
  OBJECTION,
  SHEET,
} from "../../../../text/review-words.js";
import { FoldToggle } from "../../shell/FoldToggle";
import { folds, useFold } from "../../shell/folds";
import { usePageChange } from "../auto-lens";
import { drop, escTop, raise } from "../esc-order";
import { decides } from "../fresh-press";
import { Change, headline } from "../headline";
import { ItemTile } from "../ItemTile";
import { lensEntry } from "../lens-rows";
import { type ComposerRow, type ComposerTarget, useCanDecide, useCompare } from "../model";
import { ReadOnlyNote } from "../older";
import { composerTargetOf, fileSubjectOf, hereOf, isBranch } from "./comment-subject";
import { useReturnWhy } from "./DecisionBar";
import { askedPatch, cameBackPatch, isFix, remarkInput, useDraft } from "./draft";
import { useSay } from "./ItemActions";
import { useCount, useDecision } from "./state";

/** The keys that save the box (its `onKey`: Enter, also with ⌘ or Ctrl; Shift+Enter is a new line), as `aria-keyshortcuts` says them. */
const SAVE_KEYS = "Enter Control+Enter Meta+Enter";

/** What the agent is told, in words: the file names in mono. */
function Hint({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((p, n) =>
        typeof p === "string" ? (
          p
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list built in one go
          <span key={n} className="font-mono">
            {p.mono}
          </span>
        ),
      )}
    </>
  );
}

/** «Send back to agent ↑»: the composer's send — it opens the dialog of what goes. */
function SendBack() {
  const { actions } = useCompare();
  const d = useDecision();
  const why = useReturnWhy();
  // Told as changes, the sending stands in the head, by the count of what it sends (ToldDecision.tsx).
  if (useCount().told) return null;
  return (
    <Button
      variant={d?.conflict ? "pri" : "soft"}
      size="22"
      className="rounded-full pr-0.75"
      disabled={!d?.canReturn}
      title={why}
      {...decides("return")}
      onClick={() => actions.setSheet({ kind: "return" })}
    >
      {DECISION.return}
      <span
        aria-hidden
        className={cn(
          "grid size-4 place-items-center rounded-full",
          d?.canReturn ? "bg-primary text-primary-foreground" : "bg-sunk text-muted-foreground",
        )}
      >
        <ArrowUp className="size-2.5" strokeWidth={2.4} />
      </span>
    </Button>
  );
}

/**
 * The line over the composer once a merge into main stopped on a conflict it says what «Send back to agent» below will make the agent do. The review remembers the
 * conflict until new code comes in, so the line stays until then.
 */
function ConflictLine() {
  const d = useDecision();
  if (!d?.conflict) return null;
  return (
    <p
      className="mx-3 mb-1.5 shrink-0 text-meta font-medium text-danger"
      data-testid="conflict-line"
      role="status"
    >
      {conflictLine(d.conflict)}
    </p>
  );
}

/**
 * «This item | Whole branch» — what the box is for while something is in front of it (an item, or the file
 * open in the strip); the box starts on the item or the file. With nothing in front (the box speaks to the branch) the switch
 * is there too, its «This item» off until something is selected. A chip is a button: left on it, the focus would hand
 * the next typed letters to the portal's keys («c» turns the box back to the item), so a pick gives it back (`onPicked`).
 */
function ScopeChips({
  here,
  isFile,
  branch,
  onItem,
  onBranch,
  onPicked,
}: {
  here: string | null;
  isFile: boolean;
  branch: boolean;
  onItem: () => void;
  onBranch: () => void;
  onPicked: () => void;
}) {
  const chip = (key: string, word: string, on: boolean, click: () => void, off?: boolean) => (
    <button
      key={key}
      type="button"
      aria-pressed={on}
      disabled={off}
      data-testid={`scope:${key}`}
      onClick={() => {
        click();
        onPicked();
      }}
      className={cn(
        "h-4.5 cursor-pointer rounded-full px-2 text-meta disabled:cursor-default disabled:opacity-50",
        on ? "bg-foreground text-background" : "text-muted-foreground",
      )}
    >
      {word}
    </button>
  );
  return (
    <fieldset className="m-0 flex min-w-0 gap-0.5 border-0 p-0" aria-label={COMPOSER.on}>
      {chip("item", isFile ? COMPOSER.scope.file : COMPOSER.scope.item, !branch, onItem, !here)}
      {chip("branch", COMPOSER.scope.branch, branch, onBranch)}
    </fieldset>
  );
}

/** The item the box speaks about, as its chip shows it: the kind's tile and the words; a file — its name in mono. */
function Chip({
  subject,
  effect,
  item,
  row,
}: {
  subject: Subject;
  effect?: EffectRef;
  item?: ReviewItem;
  /** The lens's row the word is about — after the item's title, «Task card · 4 priority». */
  row?: ComposerRow;
}) {
  // An entry as its row names it («Add task → Create task»); a task by its words, as its card; a Root cause by its title.
  const title =
    isEntry(subject) && subject.kind !== "data"
      ? headline(subject).main
      : subject.kind === "task" && item
        ? taskText(item)
        : describeSubject(subject).title;
  return (
    <span
      className="inline-flex h-4.5 max-w-full min-w-0 items-center gap-1.25 rounded-sm bg-sunk pr-2 pl-1 text-meta ring-1 ring-border ring-inset"
      data-testid="composer-chip"
    >
      {subject.kind === "file" || subject.kind === "edit" ? null : subject.kind === "task" ? (
        <ItemTile task />
      ) : (
        <ItemTile kind={subject.kind} />
      )}
      <span className={cn("min-w-0 truncate", subject.kind === "file" && "font-mono")}>
        {effect ? (
          <>
            {effect.label}
            {effect.value && (
              <>
                {" "}
                <Change pair={effect.value} />
              </>
            )}
          </>
        ) : subject.kind === "file" ? (
          subject.path.slice(subject.path.lastIndexOf("/") + 1)
        ) : row ? (
          <>
            {title} · {row.n} {row.change}
          </>
        ) : (
          title
        )}
      </span>
    </span>
  );
}

/**
 * Where a drawing of the box stands: the panel's foot, the open lens, or inside the selected item's card. In the side
 * panel the box about the selected item opens in that item's card, under its buttons (the
 * box beside the item it is about, not at the panel's foot); the foot keeps the folded line and the whole branch's box.
 */
type Place = "panel" | "lens" | { card: string };
// While a lens holds an element, the lens's box is the live one: it takes the asks, the focus and Esc, and the panel's
// is only its folded line; with no lens, the panel's hears the asks and draws the box — or leaves it to the card.

/** The list beside has cards that draw the box inside (the side panel; not the bottom panel's list with its card aside). */
export const CardsHoldComposer = createContext(false);

// The cards drawn now that can hold the box: the selected card registers its uid while it is drawn (`CardComposer`).
const hosts = new Set<string>();
const hostWatch = new Set<() => void>();
let hostsAt = 0;
const hostsChanged = () => {
  hostsAt++;
  for (const f of hostWatch) f();
};
const watchHosts = (f: () => void) => {
  hostWatch.add(f);
  return () => hostWatch.delete(f);
};
const useHosts = () => {
  useSyncExternalStore(watchHosts, () => hostsAt);
  return hosts;
};

/** The focus in the box's text, the caret after the words already there (brought back, or carried along), to go on. */
const focusText = (el: HTMLTextAreaElement) => {
  el.focus();
  el.setSelectionRange(el.value.length, el.value.length);
};

// The focus is asked for once and taken by whichever drawing is live and open when it draws: the box opened on an item
// moves into its card (or back to the foot on «Whole branch»), and the drawing that holds it then takes the focus.
let focusAsked = false;

/** On an older commit the review is read only — the box gives way to the note of why (older.tsx). */
export function Composer({ inLens = false }: { inLens?: boolean }) {
  return !useCanDecide() ? (
    <ReadOnlyNote className="m-2 shrink-0" />
  ) : (
    <ComposerBox place={inLens ? "lens" : "panel"} />
  );
}

/** The box inside the selected item's card `id`, under its buttons: drawn only while it is open on that item. */
export function CardComposer({ id }: { id: string }) {
  const holds = useContext(CardsHoldComposer);
  useEffect(() => {
    if (!holds) return;
    hosts.add(id);
    hostsChanged();
    return () => {
      hosts.delete(id);
      hostsChanged();
    };
  }, [holds, id]);
  const can = useCanDecide();
  return holds && can ? <ComposerBox place={{ card: id }} /> : null;
}

function ComposerBox({ place }: { place: Place }) {
  const { state, actions } = useCompare();
  const inLens = place === "lens";
  const card = typeof place === "object" ? place.card : null;
  // The line of a change the page shows by itself holds the box as its lens would.
  const onPage = usePageChange() !== null;
  const lensOpen = !!lensEntry(state) || onPage;
  // The asks are heard by the lens's box while a lens is open, else by the panel's: the one always drawn.
  const asks = !card && inLens === lensOpen;
  const cards = useHosts();
  const folded = useFold("composer");
  const { say, error, busy } = useSay();
  // The words and the item they are for outlive this drawing of the box (draft.ts).
  const [draft, change] = useDraft();
  const { text, asked, seen, parked } = draft;
  const selected = hereOf(state);
  // Told as changes, a comment on one is written in its card: the box speaks to the whole branch, whatever stands lit on the
  // site — unless an item of Twinfork's own list asked for it.
  const told = !!useCount().told;
  const here = told ? null : selected;
  // The words stay with the item they were begun about, however the box was opened (by its line
  // too, where no ask names the item): the first word typed fixes the target to the item selected then. A selection
  // moved afterwards — a frame's J, the list rebuilt by a snapshot — changes neither the addressee nor the title.
  // With nothing in front the words are the whole branch's, and stay so.
  const setText = (next: string) =>
    change(
      next.trim() && !asked ? { text: next, asked: composerTargetOf(null, here) } : { text: next },
    );
  const setAsked = (asked: ComposerTarget | null) => change({ asked });
  // «Make it a fix»: the words end in «?» and the person wants them done, not answered.
  const asFix = !!draft.asFix;
  const setAsFix = (v: boolean) => change({ asFix: v });
  const area = useRef<HTMLTextAreaElement>(null);
  const unfold = () => {
    focusAsked = true;
    folds.set("composer", false);
  };

  // The selection moved while nothing is typed: the box speaks about the new item (a comment) — also when it moved
  // while the box was not drawn (`seen`). Words left at that item (parked, draft.ts) come back to the empty box.
  const lastSelected = useRef(seen ?? selected);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `change` is new on each drawing; what it does is the same
  useEffect(() => {
    change({ seen: selected });
    const moved = lastSelected.current !== selected;
    lastSelected.current = selected;
    if (moved && !text.trim() && asked && asked.item !== selected && !(told && isBranch(asked)))
      return setAsked(null);
    const back = cameBackPatch(draft, selected);
    if (back) change(back);
  }, [selected, text, asked, parked]);

  // An ask (`comment` / `object`): the box unfolds on it and takes the focus, then the request is taken — a box drawn
  // anew does not answer it again. Another item's words are not dropped: they are parked with their item and
  // come back when the box speaks of it again.
  const ask = state.composer;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new request is a new `n`; the rest is read once
  useEffect(() => {
    if (!ask || !asks) return;
    const target: ComposerTarget =
      ask.mode === "objection"
        ? { item: ask.item, mode: "objection", effect: ask.effect }
        : { item: ask.item, mode: ask.mode, ...(ask.row ? { row: ask.row } : {}) };
    change(askedPatch(draft, target, selected));
    unfold();
    actions.takeComposer(ask.n);
  }, [ask?.n, asks]);

  const target = composerTargetOf(asked, here);
  // The box about the selected item stands in its card when that card is drawn here; the rest at the foot.
  const inCard =
    !lensOpen && !isBranch(target) && !!selected && target.item === selected && cards.has(selected);
  const live = inLens ? lensOpen : card ? inCard && target.item === card : !lensOpen && !inCard;

  // The focus goes to the text once the box is drawn open.
  useEffect(() => {
    if (!live || folded || !focusAsked) return;
    focusAsked = false;
    const el = area.current;
    if (!el) return;
    focusText(el);
    // The drawing that took it may be gone a moment later (the box moved into a card or back to the foot in the same
    // ask): the focus goes on to the box drawn now.
    requestAnimationFrame(() => {
      const now = document.querySelector<HTMLTextAreaElement>('[data-testid="composer"] textarea');
      if (now && now !== document.activeElement && !now.contains(document.activeElement))
        focusText(now);
    });
  });
  const fold = () => folds.set("composer", true);

  // Esc folds the box (the keys sheet: «Close the comment box or the lens»): when the lens is open too, the one opened
  // last (`esc-order.ts`); a dialog hears its own.
  useEffect(() => {
    if (folded || !live) return;
    raise("composer");
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || escTop() !== "composer") return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      // Taken: the lens under the box hears this Esc as done (one Esc, one layer).
      e.preventDefault();
      folds.set("composer", true);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      drop("composer");
      document.removeEventListener("keydown", onKey);
    };
  }, [folded, live]);

  // The lens's box and the card's are drawn only open and live; the panel's is a line while folded, or while the lens
  // holds the live one.
  if ((inLens || card) && (folded || !live)) return null;
  // Open in the card: the foot has no line (the card's box has «Send back» too).
  if (!folded && inCard && place === "panel") return <ConflictLine />;
  if (folded || !live) {
    return (
      <>
        <ConflictLine />
        <div
          className="mx-1.5 mb-1.5 flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-pane pr-1 shadow-lift"
          data-testid="composer-line"
        >
          {/* The whole strip up to «Send back» is the button, its key C inside: a click on the edge or beside the key
              opens the box instead of leaving what is typed next to the portal's keys. */}
          <button
            type="button"
            className="flex min-w-0 flex-1 cursor-text items-center gap-1.5 self-stretch rounded-l-xl pl-2.5 text-left text-ui text-muted-foreground outline-none focus-visible:outline-2 focus-visible:outline-ring"
            aria-keyshortcuts={told ? undefined : capOf("remark")}
            onClick={unfold}
          >
            <span className="min-w-0 flex-1 truncate">
              {here ? COMPOSER.line : COMPOSER.lineBranch}
            </span>
            {/* C is the open change's then. */}
            {!told && (
              <Kbd variant="quiet" aria-hidden>
                {capOf("remark")}
              </Kbd>
            )}
          </button>
          <SendBack />
        </div>
      </>
    );
  }

  const view = state.review;
  const item = view?.review.items.find((i) => i.id === target.item);
  const entry = state.entries.find((e) => e.uid === target.item);
  // A file with no item yet is a subject from the branch map; the whole branch has none, and needs none.
  const subject: Subject | undefined =
    item?.subject ?? entry ?? fileSubjectOf(state.branchmap?.files, target.item);
  const branch = isBranch(target);
  const writable = !!subject || branch;
  const objection = target.mode === "objection" ? target : null;
  const root = objection && item?.subject.kind === "data" ? item : undefined;
  const open = root && objection ? objectionAt(root, objection.effect) : undefined;
  const found =
    objection && root && view && !open ? effectAt(view.review, root, objection.effect) : null;
  const effect = open?.objection.effect ?? (found && typeof found === "object" ? found : undefined);
  const mode = target.mode;
  const question = mode === "question";
  // In its card the box needs no chip: the card is the item. A chip that says more stays — an objection's effect, a lens row.
  const bare = !!card && !objection && !(target.mode !== "objection" && target.row);
  const headless = bare && subject?.kind !== "file" && mode === "comment";

  // A comment that ends in «?» is sent as a question: said under the box, with the way to make it a fix.
  const endsAsked = !objection && !question && isQuestion({ text });
  const fixed = isFix(text, asFix, question);
  const done = () => {
    change({ text: "", asked: null, asFix: false });
    fold();
  };
  const write = async (input: SayInput) => {
    if (await say(target.item, input)) done();
  };
  const save = () => {
    if (!writable || busy) return;
    const words = text.trim();
    if (objection) {
      if (open || !effect) return;
      void write({
        type: "objection",
        effect: objection.effect,
        ...(words ? { text: words } : {}),
      });
      return;
    }
    if (!words) return;
    const input = remarkInput(target, words, fixed);
    if (input) void write(input);
  };
  // As in Claude: ↵ saves, ⇧↵ is a new line; ⌘↵ / Ctrl+↵ save too. A word being composed (an input
  // method's candidate) is not a save; ↵ on an empty box does nothing.
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey || text.trim()) save();
  };
  // An objection's word is optional: its save is there with nothing typed.
  const canSave = writable && (objection ? !!effect && !open : !!text.trim());
  const saveWord = objection ? OBJECTION.save : question ? SHEET.saveQuestion : SHEET.saveRemark;
  const sends: Piece[] =
    objection && root?.subject.kind === "data" && effect
      ? objectionSends(root.subject.root, effect)
      : branch
        ? [COMPOSER.branchSends]
        : subject && !objection
          ? describeSubject(subject, { files: item?.files ?? [] }).sends
          : [];

  return (
    <>
      {!inLens && !card && <ConflictLine />}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click through to the field, the keyboard reaches it by Tab */}
      <section
        aria-label={COMPOSER.name}
        className={cn(
          "flex shrink-0 flex-col rounded-xl bg-pane py-1.5 pr-1.5 pl-2.25",
          inLens ? "mx-1 border" : card ? "mt-2 border" : "mx-1.5 mb-1.5 shadow-lift",
        )}
        data-testid="composer"
        data-place={card ? "card" : inLens ? "lens" : "panel"}
        data-mode={mode}
        // A click on the box's own words (its title, the line of the chip) is a click into the box: the field takes the
        // focus, so what is typed next is written, not heard as keys. A button or a link keeps its click.
        onClick={(e) => {
          if (
            !(e.target as HTMLElement).closest("button, a, input, textarea, select, [role=button]")
          )
            area.current?.focus();
        }}
      >
        <div className="flex min-w-0 shrink-0 items-center gap-1.5">
          {!objection && (selected || branch) && !(told && branch) ? (
            <ScopeChips
              here={selected}
              isFile={subject?.kind === "file" && !branch && target.item === selected}
              branch={branch}
              onItem={() => setAsked(null)}
              onBranch={() => setAsked({ item: BRANCH_UID, mode: "comment" })}
              onPicked={() => {
                // A pick may move the box (into the card, or to the foot): the drawing that holds it takes the focus.
                focusAsked = true;
                area.current?.focus();
              }}
            />
          ) : null}
          <span className="flex-1" />
          <FoldToggle of="composer" />
        </div>
        <div
          className={cn("mt-1 flex min-w-0 shrink-0 items-center gap-1.5", headless && "hidden")}
          data-testid="composer-head"
        >
          {branch ? (
            <span className="text-meta" data-testid="composer-on-branch">
              {COMPOSER.on} <b className="font-semibold">{COMPOSER.wholeBranch}</b>
            </span>
          ) : subject?.kind === "file" ? (
            <span className="min-w-0 truncate text-meta" data-testid="composer-on-file">
              {COMPOSER.on}{" "}
              <b className="font-mono font-semibold" title={subject.path}>
                {subject.path.slice(subject.path.lastIndexOf("/") + 1)}
              </b>
            </span>
          ) : bare ? null : subject ? (
            <Chip
              subject={subject}
              item={item}
              effect={objection ? effect : undefined}
              row={target.mode === "objection" ? undefined : target.row}
            />
          ) : (
            <span className="text-meta text-muted-foreground">{COMPOSER.none}</span>
          )}
          {mode !== "comment" && (
            <span className="shrink-0 text-meta text-muted-foreground">{COMPOSER.mode[mode]}</span>
          )}
        </div>
        <div className="max-h-52 overflow-y-auto">
          {objection && !open && effect && root?.subject.kind === "data" && (
            <div
              className="mt-1.5 rounded-md bg-sunk px-2 py-1.5"
              data-claim
              data-testid="objection-claim"
            >
              <div className="text-caption text-muted-foreground uppercase">
                {OBJECTION.claimHead}
              </div>
              <div className="text-ui">
                {OBJECTION.claimText(effect.label, root.subject.root.label)}
                {effect.value && (
                  <>
                    : <Change pair={effect.value} />
                  </>
                )}
              </div>
            </div>
          )}
          {typeof found === "string" && (
            <p className="pt-1.5 text-ui font-medium text-danger">{found}</p>
          )}
        </div>
        <textarea
          ref={area}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          disabled={!writable}
          rows={2}
          aria-label={COMPOSER.label[mode]}
          placeholder={
            objection
              ? OBJECTION.placeholder
              : question
                ? COMPOSER.placeholder.question
                : COMPOSER.placeholder.comment
          }
          className="field-sizing-content block max-h-40 min-h-12 w-full shrink-0 resize-none bg-transparent pt-1.5 pb-2 text-item text-foreground outline-none placeholder:text-muted-foreground"
        />
        {question && <p className="pb-1 text-meta text-muted-foreground">{SHEET.questionNote}</p>}
        {item && !branch && !objection && verdictOf(item) === "accepted" && (
          <p className="pb-1 text-ui text-kind-changed-ink" data-testid="takes-accept-back">
            {COMPOSER.accepted}
          </p>
        )}
        {(endsAsked || fixed) && (
          <p
            className="pb-1 text-meta text-muted-foreground"
            data-testid="asked-note"
            data-as={fixed ? "fix" : "question"}
          >
            {fixed ? ASKED.sentAsFix : ASKED.sentAs}
            {" · "}
            <button
              type="button"
              data-testid="asked-switch"
              className="cursor-pointer underline decoration-border underline-offset-3"
              onClick={() => {
                setAsFix(!fixed);
                area.current?.focus();
              }}
            >
              {fixed ? ASKED.makeQuestion : ASKED.makeFix}
            </button>
          </p>
        )}
        {sends.length > 0 && (
          <p className="pb-1.5 text-meta text-muted-foreground" data-sends>
            <Hint pieces={sends} />
          </p>
        )}
        {error && <p className="pb-1.5 text-ui font-medium text-danger">{error}</p>}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          <span
            className="mr-auto whitespace-nowrap text-meta text-muted-foreground"
            data-testid="composer-keys"
          >
            {COMPOSER.keys}
          </span>
          {canSave && (
            <Button
              variant="pri"
              size="22"
              disabled={busy}
              aria-keyshortcuts={SAVE_KEYS}
              onClick={save}
            >
              {saveWord}
              <Kbd variant="quiet" aria-hidden>
                {COMPOSER.saveKey}
              </Kbd>
            </Button>
          )}
          <SendBack />
        </div>
      </section>
    </>
  );
}
