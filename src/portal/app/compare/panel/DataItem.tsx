// The item of a data root. The head «Spent
// is computed differently», under it «Root cause · BudgetSummary.tsx:24 · BudgetSummary» (`DataSub`); under the
// selected one — the way «Request · Server response · Screen» with the stretch where the value broke, the verdict's
// sentence, why there is no place in the code, the tree «● Spent [cause] … / ├ └ … [follows]» with one line under what
// follows, «Seen on» chips, and «✓ Accept · ✎ Comment · ? Question · Details for the agent»; under an unselected one —
// the tree and «Seen on» (`DataEcho`). Everything is read from `root`: nothing is derived here.
// «Shouldn't change» (was «Object») in a row of what follows: on hover and on focus —
// always in the narrow window, which has no cursor; it opens the composer as an objection. An objected row stands out
//: its own thread under it, «Withdraw objection» / «Keep open».
import { memo, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { samePages } from "../../../../branchmap/templates.js";
import { capOf } from "../../../../compare/keytable.js";
import {
  type DataEntry,
  dataUid,
  type ElementEntry,
  isElement,
  pageOf,
} from "../../../../compare/list.js";
import { pickedEntry } from "../../../../compare/rows.js";
import { echoOn, headlineOn, rootOn, seenOn } from "../../../../data/head.js";
import { rowsOf } from "../../../../data/list-rows.js";
import type { DataRoot, EchoRef, ValuePair } from "../../../../data/types.js";
import { legCell } from "../../../../data/words.js";
import { DATA_PACKAGE_NOTE } from "../../../../review/package.js";
import {
  objectionAt,
  openObjectionStates,
  openObjections,
  sameEffect,
  verdictOf,
} from "../../../../review/thread.js";
import type { EffectAddress, ObjectionState } from "../../../../review/types.js";
import {
  chainPairText,
  DATA_BAND,
  echoNote,
  FILE_WORDS,
  HEAD_LEAD,
  IF_FRONT,
  LEG_WORD,
  LEGS,
  NO_CODE,
  NOISE,
  placeText,
  probableCaveat,
  ROLE_WORD,
  TREE,
  verdictWord,
} from "../../../../text/data-words.js";
import { OBJECTION } from "../../../../text/review-words.js";
import { useWorkspace } from "../../shell/layout";
import { Change } from "../headline";
import { useCompare } from "../model";
import { ACTS, ItemActions } from "../review/ItemActions";
import { AgentWord, StateMark } from "../review/marks";
import { split, useReviewView } from "../review/state";
import { ObjectionThread } from "../review/Thread";
import { RowsGroup } from "./DataRows";
import { SeenOnChips } from "./SeenOn";
import { CauseRow, DATA, FOLLOWS_TAG, NOTE, ROW, TAG } from "./tree-style";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «BudgetSummary.tsx:24»: the file's name and the line; the whole path is the hover's. */
const fileLine = (c: NonNullable<DataRoot["code"]>): string =>
  `${split(c.file).name}${placeText(c).slice(c.file.length)}`;

/** A small word on a tinted capsule («cause», «follows», «objection»): caption size, 500. */
/** The data kind's colours (kinds.ts): the soft background and ink of a tag, the dot. */

/**
 * What base answered to the same request twice — the
 * evidence that the value varies by itself, in a dashed box over the way.
 */
function NoiseEvidence({ root }: { root: DataRoot }) {
  const n = root.noise;
  if (root.verdict !== "noise" || !n?.seen) return null;
  return (
    <div
      data-noise-evidence
      className="mt-1.75 rounded-md border border-dashed border-muted-foreground px-2 py-1.5 text-meta"
    >
      <span className="block text-caption text-muted-foreground uppercase">Evidence</span>
      <code className="block font-mono text-caption">
        {n.request} → {n.field}: <span className="font-medium">{n.seen.first}</span>, then{" "}
        <span className="font-medium">{n.seen.again}</span>
      </code>
      <span className="text-muted-foreground">{NOISE.evidenceNote}</span>
    </div>
  );
}

/**
 * The line under the head: «Root cause · BudgetSummary.tsx:24 · BudgetSummary», the
 * file's name with its whole path on hover; a noise root's «Noise · base answers differently each time».
 * Under it, in the row too: the caveat of a verdict matched by value, or — accepted, an Effect
 * objected to — that the accept leaves it out.
 */
export function DataSub({ root }: { root: DataRoot }) {
  const view = useReviewView();
  const item = view?.byId.get(dataUid(root.key));
  const objected = item && verdictOf(item) === "accepted" ? openObjections(item).length : 0;
  const c = root.code;
  const caveat = probableCaveat(root);
  return (
    <>
      <span className="block">
        {root.verdict === "noise" ? (
          <>
            <strong className="font-medium text-foreground">
              {capital(verdictWord(root.verdict))}
            </strong>
            {` · ${root.sentence}`}
          </>
        ) : (
          <span className={DATA.ink}>{HEAD_LEAD[root.verdict]}</span>
        )}
        {c && (
          <>
            {" · "}
            {/* Unknown: the front's change on the value's way — the cause, if it is in the front. */}
            {root.verdict === "unknown" && <span>{IF_FRONT} — </span>}
            <code
              data-code={`${c.file}:${c.line}`}
              data-testid={`code:${c.file}:${c.line}`}
              title={placeText(c)}
              className="font-mono text-caption break-all"
            >
              {root.verdict === "file" ? c.file : fileLine(c)}
            </code>
            {c.name && ` · ${c.name}`}
          </>
        )}
      </span>
      {objected ? (
        <span className="block">{OBJECTION.rootAccepted(objected)}</span>
      ) : (
        caveat && (
          // Matched by value, not by the field's name: the verdict with its caveat for the sentence — in the row. A
          // request above a front root answered differently: the same line.
          <span
            className="block"
            {...(root.answeredAbove ? { "data-answered-above": "" } : { "data-by-value": "" })}
          >
            <strong className="font-medium text-foreground">
              {verdictWord(root.verdict, true)}
            </strong>
            {` · ${caveat}`}
          </span>
        )
      )}
    </>
  );
}

/**
 * Under the strip: the verdict's sentence — «The server sent the same data; the number broke on its way to
 * the screen — in the component.» Not for noise and not for a verdict matched by value: their line under the head
 * stands for it.
 */
function Sentence({ root }: { root: DataRoot }) {
  if (root.verdict === "noise" || root.byValue) return null;
  return (
    <p data-sentence className="mt-1.75 mb-0 text-meta text-muted-foreground">
      {root.sentence}
    </p>
  );
}

/** The way of the value in three cells; the broken one is in the data colour. */
export function PathStrip({ root }: { root: DataRoot }) {
  return (
    <div
      data-path
      // Columns as wide as their longest word: a field name («lastExpenseAt») is not split.
      className="mt-1.75 grid grid-cols-[auto_auto_auto] overflow-hidden rounded-md text-meta ring-1 ring-border ring-inset"
    >
      {LEGS.map((leg) => {
        const name = LEG_WORD[leg];
        const { state, cutRows } = root.path[leg];
        // A list compared only in part is said in the data colour too.
        const marked = state === "differs" || !!cutRows;
        // Base's own variation: gray, not the data colour — no version's doing.
        const varies = state === "varies";
        return (
          <div
            key={leg}
            data-leg={leg}
            data-state={state}
            data-cut-rows={cutRows ? `${cutRows.kept}/${cutRows.of}` : undefined}
            data-testid={`leg:${leg}:${state}`}
            className={cn(
              "min-w-0 border-l px-1.75 py-1 first:border-l-0",
              marked && cn(DATA.soft, DATA.ink, "font-medium"),
              varies && "bg-sunk font-medium",
            )}
          >
            <div className={cn("font-normal", (!marked || varies) && "text-muted-foreground")}>
              {name}
            </div>
            <div className="break-words">{legCell(root, leg)}</div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * A data file's root has no way «Request → Server response → Screen» — the file reached the page
 * through the code that reads it. In its place: the file's top-level keys, each with how many of the values under it it moves.
 */
function FileKeys({ root }: { root: DataRoot }) {
  const keys = Object.entries(root.file?.keys ?? {});
  if (!keys.length) return null;
  return (
    <div data-file-keys className="mt-1.75 flex flex-wrap gap-1.5" title={FILE_WORDS.keysTitle}>
      {keys.map(([key, n]) => (
        <span
          key={key}
          data-testid={`file-key:${key}`}
          className={cn(
            "rounded-md px-1.5 py-0.5 font-mono text-caption ring-1 ring-inset ring-border",
            DATA.soft,
            DATA.ink,
          )}
        >
          {key} <strong className="font-sans font-semibold">{n}</strong>
        </span>
      ))}
    </div>
  );
}

/** In the card: why there is no place in the code. A place there is stands in the line under the head (`DataSub`). */
function NoCodePlace({ root }: { root: DataRoot }) {
  if (root.code) return null;
  return (
    <p data-no-code data-testid="no-code" className="mt-1.75 mb-0 text-meta text-muted-foreground">
      {root.noCode ?? NO_CODE.prod}
    </p>
  );
}

/** A pair of the chain as `chainPairText` says it, with the old number struck through. */
const PairLine = ({ p }: { p: ValuePair }) =>
  p.base === p.branch ? (
    chainPairText(p)
  ) : (
    <>
      {p.what}: <Change pair={p} />
    </>
  );

/** The chain top to bottom: request, components, screen — what went in and out of each. */
function Chain({ root }: { root: DataRoot }) {
  return (
    <div data-chain className="mt-1.75 rounded-md bg-sunk px-2 py-1.5 text-meta">
      <ol className="m-0 list-none p-0">
        {root.chain.map((l, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the chain is positional
          <li key={k} data-link-role={l.role} className="relative pb-1.5 pl-4 last:pb-0">
            <span
              className={cn(
                "absolute top-1 left-0 size-2 rounded-full border-pill",
                l.role === "root"
                  ? cn("border-transparent", DATA.dot)
                  : "border-muted-foreground/50 bg-pane",
              )}
            />
            <span className="font-medium">{l.name}</span>
            {l.role !== "same" && (
              <span
                className={cn(
                  TAG,
                  "ml-1.5",
                  l.role === "root"
                    ? cn(DATA.soft, DATA.ink)
                    : l.role === "new-answer"
                      ? // Asked the same, answered differently: an
                        // outline, neither the root's fill nor the Effect's.
                        "text-foreground ring-1 ring-muted-foreground ring-inset"
                      : "bg-pane text-muted-foreground",
                )}
              >
                {ROLE_WORD[l.role]}
              </span>
            )}
            {l.code && (
              <code className="mt-0.5 block font-mono text-caption break-all text-muted-foreground">
                {placeText(l.code)}
              </code>
            )}
            {l.input.length > 0 && (
              <span className="block">
                in:{" "}
                {l.input.map((p, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: values in their order
                  <span key={i}>
                    {i > 0 && "; "}
                    <PairLine p={p} />
                  </span>
                ))}
              </span>
            )}
            {l.output.length > 0 && (
              <span className="block">
                out:{" "}
                {l.output.map((p, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: values in their order
                  <span key={i}>
                    {i > 0 && "; "}
                    {p.what} <Change pair={p} />
                  </span>
                ))}
              </span>
            )}
            {l.note && <span className="block text-muted-foreground">{l.note}</span>}
          </li>
        ))}
      </ol>
      <p className="mt-1.5 mb-0 text-caption text-muted-foreground">{DATA_PACKAGE_NOTE}</p>
    </div>
  );
}

/** «Data Z» — the item's band over the canvas; pressed again, closed. */
function DataBandButton({ uid }: { uid: string }) {
  const { state, actions } = useCompare();
  const open = state.dataBand === uid;
  return (
    <Button
      variant="soft"
      size="22"
      aria-keyshortcuts={capOf("lens")}
      aria-pressed={open}
      data-testid="data-band-button"
      onClick={() => actions.openData(open ? null : uid)}
    >
      {DATA_BAND.button}
      <Kbd variant="quiet" aria-hidden>
        {capOf("lens")}
      </Kbd>
    </Button>
  );
}

/**
 * Under the selected data item, in this order: the way (the numbers of the page it is on), the verdict's
 * sentence, why there is no place in the code, the tree of the cause and «Seen on»; then the row «✓ Accept» ·
 * «✎ Comment» · «? Question» · the quiet «Details for the agent» at the right, which opens the chain under it.
 */
export function DataDetail({ entry, own = true }: { entry: DataEntry; own?: boolean }) {
  const { root } = entry;
  const [open, setOpen] = useState(false);
  const details = (
    <Button
      variant="ghost"
      size="22"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="ml-auto"
    >
      {open ? "Hide details" : "Details for the agent"}
    </Button>
  );
  return (
    <div>
      <NoiseEvidence root={root} />
      {root.verdict === "file" ? (
        <FileKeys root={root} />
      ) : (
        <PathStrip root={rootOn(root, entry.page, pageOf(entry))} />
      )}
      <Sentence root={root} />
      {root.verdict !== "file" && <NoCodePlace root={root} />}
      <CauseTree entry={entry} selected />
      {/* Inside an edit's card the decision is the edit's: here only what shows more of the number. */}
      {own ? (
        <ItemActions id={entry.uid} lens={<DataBandButton uid={entry.uid} />} more={details} />
      ) : (
        <div className={ACTS}>
          <DataBandButton uid={entry.uid} />
          {details}
        </div>
      )}
      {open && <Chain root={root} />}
    </div>
  );
}

/**
 * «Shouldn't change»: under the cursor and on focus, in a column of its own so the rows do not jump; always in the narrow window
 *. No key.
 */
function ObjectButton({ root, onClick }: { root: string; onClick: () => void }) {
  const { narrow } = useWorkspace();
  return (
    <Button
      variant="soft"
      size="22"
      title={OBJECTION.hint(root)}
      onClick={onClick}
      data-object
      className={cn(
        "shrink-0",
        !narrow &&
          "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100",
      )}
    >
      {OBJECTION.button}
    </Button>
  );
}

/**
 * An Effect with an open objection: outlined, «objection», what the person
 * claims and where the agent stands, the start of what they wrote; a click opens its thread under it, in the card of
 * the selected item.
 */
function ObjectedRow({
  uid,
  label,
  value,
  page,
  state,
  at,
  thread,
}: {
  uid: string;
  label: string;
  value?: ValuePair;
  page: string | null;
  state: ObjectionState;
  at: EffectAddress;
  /** The row's own thread is open under it (the selected card). */
  thread: boolean;
}) {
  const { actions } = useCompare();
  const [shut, setShut] = useState(false);
  const text = state.objection.text;
  const open = thread && !shut;
  return (
    <div
      data-objected={state.agent}
      data-testid={`objected:${state.agent}`}
      className="col-span-full my-1 rounded-md bg-pane px-2 py-1.5 text-ui ring-1 ring-state-done ring-inset"
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => {
            setShut(false);
            actions.select(uid);
          }}
          className="min-w-0 flex-1 cursor-pointer text-left"
        >
          <span>
            {label}
            {value && (
              <>
                {" "}
                <Change pair={value} />
              </>
            )}
          </span>{" "}
          <span className={cn(TAG, "ring-1 ring-state-done ring-inset")}>{OBJECTION.tag}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-meta text-muted-foreground">
            {page && <code className="font-mono text-caption">{page}</code>}
            {OBJECTION.claim} · <AgentWord state={state.agent} />
          </span>
          {text && !open && (
            <span className="mt-0.5 line-clamp-2 text-meta text-muted-foreground">“{text}”</span>
          )}
        </button>
        <StateMark
          mark={{ verdict: "remark", question: false, agent: state.agent }}
          label={`${OBJECTION.tag} on ${label}`}
          onClick={() => {
            setShut(false);
            actions.select(uid);
          }}
        />
      </div>
      {open && (
        <ObjectionThread id={uid} effect={at} onDone={() => setShut(true)} className="mt-1.5" />
      )}
    </div>
  );
}

/**
 * «Seen on»: the pages the item shows on — the one on
 * screen a chip with a dark edge and no fill, the ones this screen opened «✓ Name» in an
 * outline, the known ones dashed, a guess dashed, hatched and «?», one line under the
 * chips says so.
 */
function SeenOn({ entry }: { entry: DataEntry }) {
  const { state, actions } = useCompare();
  // The links seen are the screen's app's: an item of another app guesses nothing by them.
  const ours = !entry.app || !state.app || entry.app === state.app;
  const file = ours ? state.branchmap?.files.find((f) => f.roots?.includes(entry.uid)) : undefined;
  const same = file ? samePages(file, entry.page, state.seen) : [];
  // The page marked is the one the list shows it on now; an item no longer on screen has none.
  // Named by the links the screen saw to them («Website» from «/»), else by what tells them apart.
  const pages = seenOn(
    entry.root,
    entry.page,
    entry.shown?.page,
    entry.seen ?? [],
    state.seen,
    same,
    state.checked,
  );
  const go = (page: string) => {
    if (entry.app && state.app && entry.app !== state.app) actions.setApp(entry.app, page);
    else actions.open(page);
  };
  return <SeenOnChips pages={pages} go={go} />;
}

/** The tree's glyph of a row of what follows: ├, the last one └ (a pseudo-element: not in the row's text). */
const BRANCH = "before:font-mono before:text-muted-foreground";
const MIDDLE = `${BRANCH} before:content-['├']`;
const LAST = `${BRANCH} before:content-['└']`;

/**
 * The tree of the root on the
 * page it shows — the cause («cause», the line its code changed on), what follows from it on that page («follows»,
 * that page's values only) with one reason under them («accepted with it» once the cause is accepted), then «Seen on».
 * What follows is not numbered, not chosen on its own; each row can be objected to, and an objected one stays
 * here until withdrawn — of another page too, even once the agent changed it so it is no longer an Effect. «Same in
 * both: …» is not here: the root keeps no unchanged values (`chain[].output` holds the differing ones only).
 */
function CauseTree({ entry, selected = false }: { entry: DataEntry; selected?: boolean }) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { root } = entry;
  const item = view?.byId.get(entry.uid);
  const accepted = !!item && verdictOf(item) === "accepted";
  const objected = (at: EffectAddress) => (item ? objectionAt(item, at) : undefined);
  const page = pageOf(entry);
  const cause = headlineOn(root, entry.page, page);
  // The line its code changed on: a place the analysis found, not a guess (unknown) nor no one's doing (noise).
  const line =
    root.verdict !== "unknown" && root.verdict !== "noise" && root.verdict !== "file"
      ? root.code?.line
      : undefined;
  // A data file is no value on the page — no row of its own, the values under it are all there is.
  const file = root.verdict === "file";
  const onPage = useMemo(() => echoOn(root, entry.page, page), [root, entry.page, page]);
  const addressOf = (e: EchoRef) => ({ page: e.page, keys: e.keys, label: e.label });
  const echo = root.echo.filter((e) => onPage.includes(e) || objected(addressOf(e)));
  const under = state.entries.filter(
    (e): e is ElementEntry => isElement(e) && e.under === entry.uid,
  );
  // Open objections whose Effect is no longer listed (the agent changed it): rows of their own.
  const left = (item ? openObjectionStates(item) : []).filter(
    ({ objection: { effect } }) =>
      !root.echo.some((e) => sameEffect(effect, e)) && !under.some((f) => f.uid === effect.item),
  );
  const object = (effect: EffectAddress) => actions.object(entry.uid, effect);
  // The change in several rows of a list — read row by row (a view; one decision).
  const rows = useMemo(() => rowsOf(root, onPage), [root, onPage]);
  const objectedRow = (
    key: string,
    o: ObjectionState,
    at: EffectAddress,
    label: string,
    value: ValuePair | undefined,
    where: string | null,
  ) => (
    <ObjectedRow
      key={key}
      uid={entry.uid}
      label={label}
      value={value}
      page={where}
      state={o}
      at={at}
      thread={selected}
    />
  );
  /** A row of what follows: its label (the row's own for it in a group), its numbers, «Shouldn't change». */
  const effectRow = (e: EchoRef, last: boolean, label = e.label) => {
    const at = addressOf(e);
    const o = objected(at);
    const elsewhere = e.page !== page;
    if (o)
      return objectedRow(`${e.page}␟${e.label}`, o, at, label, e.value, elsewhere ? e.page : null);
    return (
      <div
        key={`${e.page}␟${e.label}`}
        data-echo
        data-testid="echo"
        className={cn(
          "group col-span-full grid grid-cols-subgrid items-baseline rounded-sm hover:bg-muted/60",
          last ? LAST : MIDDLE,
        )}
      >
        <span className={ROW}>
          <span className="max-w-full">
            {label} <span className={cn(TAG, FOLLOWS_TAG)}>{TREE.follows}</span>
          </span>
          <span className="ml-auto text-right">
            <Change pair={e.value} />
          </span>
        </span>
        {view ? <ObjectButton root={root.label} onClick={() => object(at)} /> : <span />}
      </div>
    );
  };
  return (
    // Frame d1's grid: the tree's glyph, the row (the label, its numbers on the right — under it when the panel is
    // narrow), «Shouldn't change» in a column of its own.
    <div
      data-tree
      data-echoes
      className="mt-1.75 grid grid-cols-[0.75rem_minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1 text-meta"
    >
      {!rows && !file && (
        <CauseRow label={cause.label} value={cause.value} tagged={root.verdict !== "noise"} />
      )}
      {line !== undefined && !rows && <p className={NOTE}>{TREE.changed(line)}</p>}
      {rows ? (
        <RowsGroup
          rows={rows}
          entry={entry}
          selected={selected}
          causeLabel={cause.label}
          line={line}
          effectRow={effectRow}
        />
      ) : (
        echo.map((e, k) => effectRow(e, k === echo.length - 1))
      )}
      {echo.length > 0 && !rows && (
        <p className={NOTE}>
          {file ? FILE_WORDS.note(accepted) : echoNote(cause.label, echo.length, accepted)}
        </p>
      )}
      {under.map((f) => {
        const at = { item: f.uid };
        const o = objected(at);
        return o && objectedRow(f.uid, o, at, f.label, undefined, null);
      })}
      {left.map((o) => {
        const e = o.objection.effect;
        return objectedRow(
          o.objection.id,
          o,
          e,
          e.label,
          e.value,
          e.page && e.page !== page ? e.page : null,
        );
      })}
      <SeenOn entry={entry} />
    </div>
  );
}

/**
 * Under the root's head when it is not selected: its tree and «Seen on». The selected item's card has them under its
 * strip (`DataDetail`) — not twice.
 */
export const DataEcho = memo(function DataEcho({ entry }: { entry: DataEntry }) {
  const { state } = useCompare();
  const view = useReviewView();
  // The card of the selected item (inline or beside the list) is drawn wherever there is a review.
  if (view && pickedEntry(state.selection) === entry.uid) return null;
  return <CauseTree entry={entry} />;
});
