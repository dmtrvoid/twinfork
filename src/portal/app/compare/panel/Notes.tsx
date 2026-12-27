// The notes of the list (notes without a box, a line under them — ui.js
// `UI.notice`): «API on another port» over the items, «Not
// compared: …» closing the page's items before «Off the page», «Comparison paused» over the items while a
// version does not answer, «Comparing…» while a version has not caught up, «Not compared: DB
// queries …», the lines of state and the tasks of another app, and, in the head, the pages
// compared in part. None is an item: no number, no «Accept», J / K skip them. A page compared in
// part holds the merge through the file of the branch on it, the rest hold nothing.
import {
  ChevronDown,
  ChevronRight,
  Info,
  ListTodo,
  Loader2,
  ShieldCheck,
  SquarePause,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { matches } from "../../../../branchmap/templates.js";
import { neitherAnswers, pageNotOpened } from "../../../../compare/answering.js";
import type { Entry, UnrepeatedEntry } from "../../../../compare/list.js";
import { tasksElsewhere } from "../../../../compare/rows.js";
import { partPagesOf } from "../../../../review/counting.js";
import { DIVERGED } from "../../../../text/diverged-words.js";
import { FILE_CARD } from "../../../../text/review-words.js";
import { PAGE_NOT_OPENED, PAUSED, PAUSED_ACCEPT } from "../../../../text/unavailable-words.js";
import { SIDE_NAMES } from "../../pairs/format";
import { ItemTile } from "../ItemTile";
import { useCompare } from "../model";
import { isOpenMark, markIn, unseenFiles, useReviewView } from "../review/state";
import { listSays } from "../screenSays";
import {
  ELSEWHERE_HOW,
  elsewhereTitle,
  heldNote,
  originsWord,
  partLine,
  pausedNote,
  sheetsHeldNote,
  stateLine,
  switchWord,
  taskElsewhereLine,
  tooLargeNote,
  uncomparedLine,
  uncomparedRows,
  unmeasuredNote,
} from "./noteWords";

const ICON = "mt-px size-3.25 shrink-0";

/** A note: an icon, the words, a line under it — no box (ui.js `UI.notice`). */
function NoteLine({
  icon,
  children,
  className,
  ...rest
}: { icon: ReactNode; children: ReactNode; className?: string } & Record<
  `data-${string}`,
  unknown
>) {
  return (
    <section
      className={cn(
        "flex items-start gap-2 border-b px-1 py-1.75 text-meta text-muted-foreground",
        className,
      )}
      {...rest}
    >
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
    </section>
  );
}

/** Over the items while the page has asked an API past the proxy (`apiElsewhere` is not null). */
export function ApiElsewhereCard() {
  const { state } = useCompare();
  const [how, setHow] = useState(false);
  const found = state.apiElsewhere;
  if (!found) return null;
  return (
    <NoteLine icon={<Info className={ICON} aria-hidden />} data-api-elsewhere>
      <span className="block font-medium text-foreground">{elsewhereTitle(found.requests)}</span>
      <span className="mt-px block">
        The page calls{" "}
        <code className="font-mono text-caption text-foreground">{originsWord(found.origins)}</code>{" "}
        past the Twinfork proxy: Twinfork sees none of its responses, there are no backend items for
        it, and value items never say “the server sent the same”.
      </span>
      {how && (
        <span data-how className="mt-1.5 block border-t border-dashed pt-1.5">
          {ELSEWHERE_HOW}
        </span>
      )}
      <button
        type="button"
        aria-expanded={how}
        onClick={() => setHow(!how)}
        className="mt-1 block cursor-pointer bg-transparent p-0 text-left text-foreground underline decoration-border underline-offset-3"
      >
        {how ? "Hide ‹" : "How to proxy ›"}
      </button>
    </NoteLine>
  );
}

/** At the top of the panel, however the branch is told: the review kept the app from the person's real Google Sheets. */
export function SheetsHeldCard() {
  const { state } = useCompare();
  if (!state.sheetsHeld) return null;
  const { title, text } = sheetsHeldNote(state.sheetsHeld);
  return (
    <NoteLine icon={<ShieldCheck className={ICON} aria-hidden />} data-sheets-held>
      <span className="block font-medium text-foreground">{title}</span>
      <span className="mt-px block">{text}</span>
    </NoteLine>
  );
}

/** The last row of the page's items: what on it is not compared; folded to one line. */
export function UncomparedRow() {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const u = state.diff.uncompared;
  const line = uncomparedLine(u);
  if (!line) return null;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section data-uncompared className="mt-1.5 border-t">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-2 border-b bg-transparent px-1 py-1.75 text-left text-meta font-medium text-muted-foreground"
      >
        <Info className={ICON} aria-hidden />
        <span className={cn("min-w-0 flex-1", !open && "truncate")}>
          {open ? "The page has parts Twinfork does not compare" : line}
        </span>
        <Chevron className="size-3.25 shrink-0" aria-hidden />
      </button>
      {open && (
        <div data-uncompared-list className="border-b px-1 pb-1.5">
          {uncomparedRows(u).map((r) => (
            <div
              key={r.key}
              data-kind={r.key}
              className="flex gap-2 border-b py-1.5 text-meta last:border-b-0"
            >
              <span className="w-3.5 shrink-0 text-right font-medium tabular-nums">{r.n}</span>
              <span>
                <span className="block">{r.what}</span>
                <span className="block text-muted-foreground">{r.why}</span>
              </span>
            </div>
          ))}
          <p className="m-0 mt-1.5 text-meta text-muted-foreground">
            Compare these by eye, switching with <Kbd variant="quiet">`</Kbd>
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * The versions diverged (src/compare/diverged.ts): the card over the items — the
 * step, what the idle version did, what differs since — and the group the held differences make. No item: nothing to
 * accept, no number, J / K walk past it.
 */
export function DivergedCard() {
  const { state } = useCompare();
  const diverged = state.diverged;
  // A parting that is a field's check — its item says it, no card of its own.
  if (!diverged || diverged.check) return null;
  const idle = SIDE_NAMES[diverged.idle];
  const start = diverged.cause === "start";
  return (
    <>
      <section
        data-testid="diverged-card"
        data-cause={diverged.cause}
        className={cn(
          "mx-0.5 my-1.5 rounded-lg border px-2.5 py-2 text-meta",
          start
            ? "border-kind-reworked bg-kind-reworked-soft"
            : "border-kind-changed bg-kind-changed-soft",
        )}
      >
        <div className="flex items-baseline gap-1.5">
          {start ? (
            <ItemTile kind="reworked" glyph="◇" className="translate-y-0.5" />
          ) : (
            <ItemTile kind="changed" glyph="!" className="translate-y-0.5" />
          )}
          <span className="font-medium text-ui text-foreground">
            {start ? DIVERGED.startCard : DIVERGED.card}
          </span>
          <span className="text-muted-foreground">· {DIVERGED.notItem}</span>
        </div>
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
          {start ? (
            <>
              <dt className="text-muted-foreground">{DIVERGED.chosen}</dt>
              <dd className="min-w-0 text-foreground">
                {diverged.inputs.map((x) => (
                  <span key={`${x.item}␟${x.label}`} className="block truncate">
                    {DIVERGED.input(x.label, x.base, x.branch)}
                  </span>
                ))}
              </dd>
            </>
          ) : (
            <>
              <dt className="text-muted-foreground">{DIVERGED.step}</dt>
              <dd className="text-foreground">
                {diverged.step} · {SIDE_NAMES[diverged.acted]}
              </dd>
              <dt className="text-muted-foreground">{DIVERGED.idle(idle)}</dt>
              <dd className="text-foreground">
                {DIVERGED.idleSays(diverged.missing, diverged.unrepeated)}
              </dd>
            </>
          )}
          {diverged.what.length > 0 && (
            <>
              <dt className="text-muted-foreground">{DIVERGED.since}</dt>
              <dd className="min-w-0 text-foreground">
                {diverged.what.map((w) => (
                  <span key={w} className="block truncate">
                    {w}
                  </span>
                ))}
              </dd>
            </>
          )}
        </dl>
      </section>
      {diverged.hidden > 0 && (
        <NoteLine icon={<ChevronRight className={ICON} aria-hidden />} data-testid="diverged-held">
          <span className="block font-medium text-foreground">
            {DIVERGED.group(diverged.hidden)}
          </span>
          <span className="mt-px block">{DIVERGED.groupTail}</span>
        </NoteLine>
      )}
    </>
  );
}

/**
 * Over the items while a version has not caught up
 * with the other's steps — the list waits (its items dimmed), the site is not painted.
 */
export function HeldRow() {
  const { state } = useCompare();
  const line = listSays(state).stopped === "held" ? heldNote(state.waiting) : null;
  if (!line) return null;
  return (
    <NoteLine
      icon={<Loader2 className={cn(ICON, "animate-spin")} aria-hidden />}
      data-held
      data-testid="held"
    >
      {line}
    </NoteLine>
  );
}

/**
 * Beside the decision, from any page, what
 * was compared only in part. The louder colour while a change of the branch on it waits for a person, the quiet one
 * when none does (the page was not touched, or the person has decided).
 */
export function PartLines({ className }: { className?: string }) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const parts = state.entries.filter((e) => e.kind === "uncompared" && !e.gone);
  if (!parts.length) return null;
  const waits = new Set(
    unseenFiles(state.branchmap?.files ?? [], view).flatMap((f) => partPagesOf(f.at)),
  );
  // Of a review made of the branch's edits — the pages of those still to decide.
  const places = (view?.edits?.edits ?? []).flatMap((i) =>
    i.subject.kind === "edit" && isOpenMark(markIn(view, i.id)) ? i.subject.places : [],
  );
  const holds = (page: string) => waits.has(page) || places.some((r) => matches(r, page));
  return (
    <div className={cn("flex max-h-28 flex-col gap-1 overflow-y-auto", className)}>
      {parts.map((e) => (
        <p
          key={e.uid}
          data-testid="part-line"
          data-page={e.page}
          data-holds={holds(e.page)}
          className={cn(
            "m-0 min-w-0 rounded-sm px-1.75 py-1 text-meta break-words",
            holds(e.page)
              ? "bg-kind-changed-soft text-kind-changed-ink"
              : "bg-sunk text-muted-foreground",
          )}
        >
          {partLine(e)}{" "}
          <button
            type="button"
            className="cursor-pointer bg-transparent p-0 text-kind-reworked-ink"
            onClick={() =>
              e.app && e.app !== state.app ? actions.setApp(e.app, e.page) : actions.open(e.page)
            }
          >
            {FILE_CARD.open}
          </button>
        </p>
      ))}
    </div>
  );
}

/**
 * What was seen and is no item — «Not mirrored: …» — a line of
 * state under the page's items. No number, no «Accept», J / K walk past it.
 */
export function StateLines({ lines }: { lines: readonly Entry[] }) {
  const said = lines.filter((e): e is UnrepeatedEntry => e.kind === "unrepeated");
  if (!said.length) return null;
  return (
    <div className="mt-1.5 border-t">
      {said.map((e) => (
        <p
          key={e.uid}
          data-state-line
          data-kind={e.kind}
          title={`${e.page} · ${e.detail}`}
          className="m-0 border-b px-1 py-1.75 text-meta text-muted-foreground"
        >
          {stateLine(e)}
        </p>
      ))}
    </div>
  );
}

/**
 * The review's tasks of an app the screen is not on are not drawn here (decision
 * 2026-10-17), but they are counted — one line per app, with the way to see them.
 */
export function ElsewhereTasks() {
  const { state, actions } = useCompare();
  const away = tasksElsewhere(state.tasks, state.app);
  if (!away.length) return null;
  return (
    <section data-elsewhere className="mt-1.5 border-t">
      {away.map((a) => (
        <div
          key={a.app}
          className="flex items-center gap-2 border-b px-1 py-1.75 text-meta text-muted-foreground"
        >
          <ListTodo className="size-3.25 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{taskElsewhereLine(a.uids.length, a.app)}</span>
          <Button size="22" variant="soft" onClick={() => actions.setApp(a.app)}>
            {switchWord(a.app)}
          </Button>
        </div>
      ))}
    </section>
  );
}

/**
 * Over the items when the database
 * work of some actions could not be measured — told, not skipped. Not an item.
 */
export function UnmeasuredRow() {
  const { state } = useCompare();
  const line = unmeasuredNote(state.unmeasured);
  if (!line) return null;
  return (
    <NoteLine icon={<Info className={ICON} aria-hidden />} data-unmeasured>
      {line}
    </NoteLine>
  );
}

/**
 * In the look and place of the unmeasured row, the responses whose
 * shape is not compared because they were too large to read. Not an item.
 */
export function TooLargeRow() {
  const { state } = useCompare();
  const line = tooLargeNote(state.tooLarge);
  if (!line) return null;
  return (
    <NoteLine icon={<Info className={ICON} aria-hidden />} data-too-large>
      {line}
    </NoteLine>
  );
}

/**
 * Over the items while a version does not answer — the list holds still (the banner over
 * the site says why and what to do), its items dimmed.
 */
export function PausedRow() {
  const { state } = useCompare();
  const line = listSays(state).stopped === "paused" ? pausedNote(state.unavailable) : null;
  if (!line) return null;
  // Both versions did not answer on this page (not the pair as a whole): said where «No difference found» would be.
  if (pageNotOpened(state.unavailable))
    return (
      <>
        <p data-paused data-page-not-opened className="px-1 py-2.5 text-ui text-muted-foreground">
          {PAGE_NOT_OPENED}
        </p>
        {/* Neither version answers — nothing is accepted; the page's own row does not say it, this does. */}
        {neitherAnswers(state.unavailable) && (
          <p data-accept-held className="px-1 pb-2.5 text-ui text-muted-foreground">
            {PAUSED_ACCEPT}
          </p>
        )}
      </>
    );
  return (
    <NoteLine icon={<SquarePause className={ICON} aria-hidden />} data-paused>
      <span className="block font-medium text-foreground">{PAUSED}</span>
      <span className="mt-0.5 block">{line}</span>
    </NoteLine>
  );
}
