// A step done in one
// version only («Click … — done in branch only»: the other version has no such element — the branch added or took it away) is
// no node of Behaviour. It stands under the element it is missing for in the other version: an item whose element, in the
// version that has it, is the step's target or one of its ancestors (an added button, a reworked row). It is decided with
// that item — accepting the item accepts it. On a page base does not have every step of the person is one base could not
// repeat: none says more than the item «New page», so they stand under it. Found none — the step stays an item of
// Behaviour. Pure.

import type { SayInput } from "../review/types.js";
import type { Side } from "../types.js";
import { type DivergedEntry, type ElementEntry, type Entry, isElement } from "./list.js";

/** A step done in one version only (`oneVersion`: the other has no element for it, or did not repeat it). */
export const doneInOne = (e: Entry): e is DivergedEntry =>
  e.kind === "diverged" && (e.oneVersion === "no-element" || e.oneVersion === "not-repeated");

/**
 * A step both versions did, with another outcome («Action removed / New action in branch») — the card of a
 * step and its tree of consequences.
 */
export const outcomeStep = (e: Entry): e is DivergedEntry =>
  e.kind === "diverged" && e.oneVersion === "no-effect";

/** `stepTrees` of a list already read (as `stepCauses`). */
const trees = new WeakMap<readonly Entry[], Map<string, Entry[]>>();

/**
 * The tree of each step of another outcome decided «✓ Intended»: its consequences on the list (`afterStep` it), in list order,
 * by the step's uid — only of a step the list has (a consequence whose step is gone is a row of its own). The one reading of
 * «a step's tree» for the numbers, «Decide», the step's card and the rail.
 */
export function stepTrees(entries: readonly Entry[]): Map<string, Entry[]> {
  const known = trees.get(entries);
  if (known) return known;
  const steps = new Set(entries.flatMap((e) => (outcomeStep(e) ? [e.uid] : [])));
  const out = new Map<string, Entry[]>();
  for (const e of entries)
    if (e.afterStep && steps.has(e.afterStep))
      out.set(e.afterStep, [...(out.get(e.afterStep) ?? []), e]);
  trees.set(entries, out);
  return out;
}

/** In a step's tree (`stepTrees`): drawn by the step's card, no row, no member of a group of changes. */
export const inStepTree = (e: Entry, entries: readonly Entry[]): boolean =>
  !!e.afterStep && stepTrees(entries).has(e.afterStep);

/** The version a step was done in: the other one than the version that could not (`side`). */
const doneIn = (step: DivergedEntry): Side => (step.side === "base" ? "branch" : "base");

/**
 * The item a step done in one version stands under: on its page, of an element the version it was done in has and the other
 * lacks or has otherwise — added in the branch, removed from it, reworked — whose key is the step's target's or the nearest of
 * its ancestors' (`DivergedEntry.within`, nearest first); else, done in the branch, the page itself when base has no such
 * page. Undefined — none: the step is an item of its own.
 */
export function stepCause(step: DivergedEntry, entries: readonly Entry[]): string | undefined {
  return causeIn(step, entries.filter(isElement), newPagesOf(entries));
}

/** The pages base does not have — app and page → the uid of the item «New page». */
const newPagesOf = (entries: readonly Entry[]): Map<string, string> =>
  new Map(
    entries.flatMap((e) =>
      e.kind === "new-page" && !e.gone ? [[pageKey(e), e.uid] as const] : [],
    ),
  );

const pageKey = (e: Pick<Entry, "page" | "app">): string => `${e.app ?? ""}␟${e.page}`;

function causeIn(
  step: DivergedEntry,
  elements: readonly ElementEntry[],
  newPages: ReadonlyMap<string, string>,
): string | undefined {
  const within = step.within ?? [];
  const has = doneIn(step) === "branch" ? "added" : "removed";
  const fits = elements.filter(
    (e) => e.page === step.page && (e.kind === has || e.kind === "reworked"),
  );
  for (const key of within) {
    const hit = fits.find((e) => e.item.key === key);
    if (hit) return hit.uid;
  }
  return doneIn(step) === "branch" ? newPages.get(pageKey(step)) : undefined;
}

/** `stepCauses` of a list already read: the list's entries are read by the numbers, the panel and the count alike. */
const read = new WeakMap<readonly Entry[], Map<string, string>>();

/** Every step done in one version that has an item to stand under: step uid → that item's uid. */
export function stepCauses(entries: readonly Entry[]): Map<string, string> {
  const known = read.get(entries);
  if (known) return known;
  const elements = entries.filter(isElement);
  const newPages = newPagesOf(entries);
  const out = new Map<string, string>();
  for (const e of entries) {
    if (!doneInOne(e)) continue;
    const cause = causeIn(e, elements, newPages);
    if (cause) out.set(e.uid, cause);
  }
  read.set(entries, out);
  return out;
}

/**
 * The list's entries as rows see them: the steps that stand under an element taken aside (`attached`, by that item's uid, in
 * list order) — no rows of their own, the item's card says them — and the rest (`entries`). One rule for the numbers, the list
 * and the rail.
 */
export function stepsAside(entries: readonly Entry[]): {
  entries: Entry[];
  attached: Map<string, Entry[]>;
} {
  const causes = stepCauses(entries);
  const attached = new Map<string, Entry[]>();
  for (const e of entries) {
    const cause = causes.get(e.uid);
    if (cause) attached.set(cause, [...(attached.get(cause) ?? []), e]);
  }
  return { entries: entries.filter((e) => !causes.has(e.uid)), attached };
}

/** The steps that stand under `item`; [] — none. */
export const stepsUnder = (item: string, entries: readonly Entry[]): string[] =>
  [...stepCauses(entries)].flatMap(([step, cause]) => (cause === item ? [step] : []));

/**
 * The writes one word on `item` comes to: the word itself, and — an accept of the whole item, or one taken back — the same for
 * each step that stands under it. A remark, an accept of one change (`part`) stays the item's.
 */
export function sayAlong(
  item: string,
  input: SayInput,
  entries: readonly Entry[],
): { uid: string; input: SayInput }[] {
  const whole = (input.type === "accept" || input.type === "unaccept") && !input.part;
  const along = whole ? stepsUnder(item, entries) : [];
  return [item, ...along].map((uid) => ({ uid, input }));
}
