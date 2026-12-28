// The versions are diverged: a mirrored click or input (a value or keys typed, a key pressed) did something in one of
// them and nothing in the other, or could not be repeated there at all. From then on the two frames show
// different states — a front-end app keeps its input in memory, no request carries it — and what the list finds
// compares them: consequences, not changes of the branch. A new entry is held back: not counted, not accepted, not
// sent to the review; the panel shows them as one group under the card. An entry the list had before that now reads
// otherwise stays as it was, off screen — its new reading is a consequence too. The person aligns the versions by hand
// (their next click in the idle version is not repeated) or reloads both; either ends it. What was found
// after a step that has an item stays with that step, as it was seen (`Kept`, src/compare/consequences.ts) — the step's
// decision says where it goes; what was found after a step of no item (a dialog's answer, a start apart) goes, as before.
// The same holds when the versions start diverged: the page opens with another choice made in the branch
// (src/compare/inputs.ts) — its inputs are the items, what else differs on the page is their consequence.
import type { Side } from "../types.js";
import { anchorKey, effectKey } from "./anchor.js";
import {
  asItWas,
  type ConsequencesView,
  consequencesViews,
  type Kept,
  keep,
  type StepStanding,
  settle,
} from "./consequences.js";
import type { InputDiff } from "./inputs.js";
import { type Entry, isElement } from "./list.js";
import type { Diverged } from "./mirroring.js";
import { stableKey } from "./review-sync.js";
import { describeStep, isInput } from "./steps.js";

/** What the screen says of the versions being diverged. */
export interface DivergedView {
  /** `step` — a mirrored click did something in one version only; `start` — the page opened with other inputs. */
  cause: "step" | "start";
  /** `start`: the inputs the versions opened the page with differently; `step` — none. */
  inputs: InputDiff[];
  /** The step after which they are: «click “Me”»; `start` — "". */
  step: string;
  /** The version the step did something in. */
  acted: Side;
  /** The version it did nothing in. */
  idle: Side;
  /** `step`: it was input — a value or keys typed, a key pressed — not a click: «type it», not «click the same place». */
  typing?: true;
  /** `step`: the idle version has no such element — the click was on something new in `acted` (`Diverged.missing`). */
  missing?: true;
  /** `step`: why the idle version did not repeat the click at all (`Diverged.unrepeated`); absent — it did and nothing came. */
  unrepeated?: string;
  /** What the list found since, the first few rows as the list names them. */
  what: string[];
  /** How many differences found since are held back: new entries and new readings of known ones. */
  hidden: number;
  /** The person aligns by hand: their next click in `idle` is not repeated. */
  aligning: boolean;
  /** The step's own item — its card holds what was found since as its tree; absent — the step has none. */
  item?: string;
  /**
   * The idle version's browser stopped the click's form on a field whose check
   * attribute is an item of the review — the parting is that item's: no line over the site, no card «Versions diverged»;
   * the item says what each version does. `item` — that field's uid; `message` — the browser's hint; `empty` — the check
   * changed is `required` (else the field is «invalid»).
   */
  check?: DivergedCheck;
}

/**
 * What the screen says of a click on an element the branch added (`Diverged.expected`): no parting — the two pages keep being
 * compared and what differs after the click is found as usual, its effect.
 */
export interface ExpectedView {
  /** The step: «click “Me”». */
  step: string;
  /** The added element as a person reads it: «“Me”». */
  name: string;
  /** The step's own item (the card the element's item holds it under); absent — it has none. */
  item?: string;
}

/** The field's item a parting at a click is, the browser's hint, and whether the check is `required`. */
export interface DivergedCheck {
  item: string;
  field: string;
  message: string;
  empty: boolean;
}

/** A report of a step — what the person did, never what a click did: known to a parting whenever it was found. */
const isReport = (e: Entry): boolean => e.kind === "diverged" || e.kind === "unrepeated";

/** Rows of the consequences named in the view. */
const WHAT_MAX = 3;

/**
 * What an entry says of the difference — an element's kind, words and changes; another entry's whole key. Not what
 * comes to it later on its own (its code from the React facts, its pages, the way to it): that is no consequence.
 */
function readingOf(e: Entry): string {
  if (!isElement(e)) return stableKey(e);
  const said = (i: typeof e.item): unknown => [
    i.kind,
    i.label,
    i.detail,
    i.changes,
    i.children?.map(said),
  ];
  return JSON.stringify(said(e.item));
}

export class DivergedVersions {
  /**
   * `standingOf` — a step's decision (src/compare/consequences.ts `stepStanding`: its own item's verdict), asked every time:
   * the review says it.
   */
  constructor(private readonly standingOf: (step: string) => StepStanding = () => "undecided") {}

  private now: Omit<DivergedView, "what" | "hidden"> | null = null;
  /** A click on an element the branch added: said, nothing held back (`ExpectedView`). */
  private expected: ExpectedView | null = null;
  /** What was found after each step with an item, as it was seen, until the step is decided — in memory only. */
  private kept: Kept[] = [];
  /** `step`: the uid of the step's own item (`stepUidOf`); null — it has none (a dialog decided it, a start apart). */
  private step: string | null = null;
  /** `start`: the page the versions opened diverged; leaving it ends that. */
  private page: string | null = null;
  /** The entries the list had when the versions went diverged, by uid: not consequences, read as they were then. */
  private known = new Map<string, { key: string; entry: Entry }>();
  /** The versions that loaded a new document since: both — their in-memory state starts over. */
  private loaded = new Set<Side>();
  /**
   * The list as it read at the leader's latest early word of a step, by its `t0`: what a parting at that step knows. It may
   * be said late — a click held for proof (no-effect.ts) is said once its page is in, or at the person's next step — and by
   * then the list has what the click did («aria-hidden» on 17 elements of a popup opened in one version, counted).
   */
  private told: { t0: number; entries: readonly Entry[] } | null = null;

  get active(): boolean {
    return this.now !== null;
  }

  /** What the branch's addition clicked says; null — none. */
  get expectation(): ExpectedView | null {
    return this.expected;
  }

  /** The person clicked an element the branch added: its effect is the branch's own, nothing is held back. */
  expect(view: ExpectedView) {
    if (this.expected || this.now) return;
    this.expected = view;
    this.loaded.clear();
  }

  get aligning(): Side | null {
    return this.now?.aligning ? this.now.idle : null;
  }

  /** The leader told a step at its event (`t0`): the list as it reads now is what a parting at it knows. */
  mark(t0: number, entries: readonly Entry[]) {
    if (!this.now) this.told = { t0, entries: [...entries] };
  }

  /**
   * The versions diverged at `a`; `entries` — what the list has now; `item` — the uid of the step's own item, null — none;
   * `t0` — when the leader began the step. Told at its event (`mark`), the parting knows the list as it read then and the
   * reports of the step (its own item, «did not repeat»): what came after is the click's. Apart already — the first step stays.
   */
  start(
    a: Diverged,
    entries: readonly Entry[],
    item: string | null = null,
    check?: DivergedCheck,
    t0?: number,
  ) {
    if (this.now) return;
    const told = t0 !== undefined && this.told?.t0 === t0 ? this.told.entries : null;
    this.told = null;
    const step = describeStep(a.step.step);
    this.begin(
      {
        cause: "step",
        inputs: [],
        step,
        acted: a.acted,
        idle: a.idle,
        ...(isInput(a.step.step) ? { typing: true as const } : {}),
        ...(a.missing ? { missing: true as const } : {}),
        ...(a.unrepeated ? { unrepeated: a.unrepeated } : {}),
        ...(check ? { check } : {}),
      },
      told ? [...told, ...entries.filter(isReport)] : entries,
      null,
      item,
    );
  }

  /**
   * The page `page` opened with other inputs (`inputs`) in the two versions; `entries` — the findings that are not
   * their consequences (the inputs' own entries, other pages', what the review has).
   */
  startAt(page: string, inputs: InputDiff[], entries: readonly Entry[]) {
    if (this.now) return;
    this.begin(
      { cause: "start", inputs, step: "", acted: "branch", idle: "base" },
      entries,
      page,
      null,
    );
  }

  /** The page opened with other inputs in the two versions, and that is what they are apart by. */
  get apartAtStart(): boolean {
    return this.now?.cause === "start";
  }

  /** `start`: the versions opened apart on another page than `page` — true. */
  leftStart(page: string): boolean {
    return this.now?.cause === "start" && this.page !== page;
  }

  private begin(
    now: Omit<DivergedView, "what" | "hidden" | "aligning">,
    entries: readonly Entry[],
    page: string | null,
    step: string | null,
  ) {
    this.now = { ...now, aligning: false };
    this.step = step;
    this.page = page;
    this.known.clear();
    this.know(entries);
    this.loaded.clear();
  }

  /** Entries that are findings, never consequences: the review has a record of them. */
  know(entries: readonly Entry[]) {
    if (!this.now) return;
    for (const e of entries) {
      if (!this.known.has(e.uid)) this.known.set(e.uid, { key: readingOf(e), entry: e });
    }
  }

  /**
   * The entries a person works with — a known one that reads otherwise now, as it was — and what is held back: new
   * entries and those new readings (the frames draw neither). The step decided «✓ Intended» — its new entries are
   * items, after it.
   */
  split(entries: readonly Entry[]): { shown: Entry[]; held: Entry[] } {
    if (!this.now) return { shown: [...entries], held: [] };
    const intended =
      this.step !== null && this.standingOf(this.step) === "intended" ? this.step : null;
    const shown: Entry[] = [];
    const held: Entry[] = [];
    for (const e of entries) {
      const was = this.known.get(e.uid);
      if (!was && intended) shown.push({ ...e, afterStep: intended });
      else if (!was) held.push(e);
      else if (was.key === readingOf(e)) shown.push(e);
      else {
        shown.push(asItWas(was.entry));
        held.push(e);
      }
    }
    return { shown, held };
  }

  view(held: readonly { label: string }[]): DivergedView | null {
    if (!this.now) return null;
    return {
      ...this.now,
      what: held.slice(0, WHAT_MAX).map((e) => e.label),
      hidden: held.length,
      ...(this.step ? { item: this.step } : {}),
    };
  }

  /** «Align: click in …»: the person's next click in the idle version is theirs alone. */
  align(on = true) {
    if (this.now) this.now = { ...this.now, aligning: on };
  }

  /** A new document in `side`: once both loaded anew, nothing of the old states is left — true, it ended. */
  hello(side: Side): boolean {
    if (!this.now && !this.expected) return false;
    this.loaded.add(side);
    return this.loaded.size === 2;
  }

  /**
   * What was found after the step so far, as it was seen, under the step's item (`round` — the review's); null — the step has
   * no item, or it is not diverged.
   */
  private current(entries: readonly Entry[], round: number): Kept | null {
    if (!this.now || this.step === null) return null;
    // New entries and new readings of known ones — both what the banner counts as held (`split`). A new reading is a
    // consequence of its own — the entry as it read after the step (`␟after␟<step>`): the known entry stays what it is.
    const step = this.step;
    const changed = entries.flatMap((e): Entry[] => {
      const was = this.known.get(e.uid);
      if (!was) return [asItWas(e)];
      if (was.key === readingOf(e)) return [];
      return [{ ...asItWas(e), uid: `${e.uid}␟after␟${step}` } as Entry];
    });
    return { step, round, entries: changed };
  }

  /**
   * The entries the list did not have when the versions went diverged. Not diverged (an expected click only): none — nothing
   * was held back, and `known` is empty, so every entry would read as found since and the list would lose them all.
   */
  private foundSince(entries: readonly Entry[]): Entry[] {
    if (!this.now) return [];
    return entries.filter((e) => !this.known.has(e.uid));
  }

  /**
   * The known entries that read otherwise since the parting, as they read then: when it is over, their new reading goes with
   * the rest of its consequences (chapter 33: the draft locked in base, then typed in the branch — after «reload both» its item
   * kept the typing's text and held the merge as an earlier state).
   */
  readBack(entries: readonly Entry[]): Entry[] {
    if (!this.now) return [];
    return entries.flatMap((e) => {
      const was = this.known.get(e.uid);
      return was && was.key !== readingOf(e) ? [asItWas(was.entry)] : [];
    });
  }

  /**
   * It is over (aligned, reloaded, a new screen): the uids of the new entries found since, for the list to drop. When the
   * step has an item, they stay with it, as they were seen (`round` — the review's). The end of an expected click drops
   * nothing: its effect is items.
   */
  end(entries: readonly Entry[], round = 0): Set<string> {
    const found = new Set(this.foundSince(entries).map((e) => e.uid));
    const kept = this.current(entries, round);
    if (kept?.entries.length) this.kept = keep(this.kept, kept);
    this.now = null;
    this.expected = null;
    this.step = null;
    this.page = null;
    this.known.clear();
    this.loaded.clear();
    return found;
  }

  /**
   * Each step's consequences where its decision puts them (`settle`): an intended step's — the items for the list, but
   * those the list has again on its own (`has`: found anew since, they stay as found); the rest stay kept, those of an
   * earlier round than `round` go.
   */
  decided(round: number, has: (uid: string) => boolean): Entry[] {
    const { items, kept } = settle(this.kept, this.standingOf, round);
    this.kept = kept;
    const fresh = items.filter((e) => !has(e.uid));
    // Found by the list now: no consequence of a divergence going on.
    this.know(fresh);
    return fresh;
  }

  /** What the steps hold back, for the step card: the sets kept, then what is being found now. */
  views(entries: readonly Entry[], round: number): ConsequencesView[] {
    if (!this.kept.length && this.step === null) return [];
    return consequencesViews(this.kept, this.current(entries, round), this.standingOf);
  }

  /** Another list (another app, an older commit): nothing kept goes with it. */
  forget() {
    this.end([]);
    this.kept = [];
    this.told = null;
  }
}

/** The attributes of a form field the browser checks a form by before it sends it. */
const CHECKS = new Set([
  "required",
  "pattern",
  "min",
  "max",
  "minlength",
  "maxlength",
  "step",
  "type",
]);

/**
 * The item of the field the idle version's browser stopped the form for, when a
 * check attribute of it changed (`required: added`) — the parting is that change's; null — no such item (a parting as
 * decided).
 */
export function checkOf(d: Diverged, entries: readonly Entry[]): DivergedCheck | null {
  const b = d.blocked;
  if (!b) return null;
  const key = effectKey(d.idle, anchorKey(b.field));
  for (const e of entries) {
    if (!isElement(e) || e.gone || !e.keys.includes(key)) continue;
    const checks = e.item.changes.filter((c) => c.field === "attr" && c.name && CHECKS.has(c.name));
    if (!checks.length) continue;
    return {
      item: e.uid,
      field: e.item.label,
      message: b.message,
      empty: checks.some((c) => c.name === "required"),
    };
  }
  return null;
}
