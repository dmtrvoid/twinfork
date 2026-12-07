// The folds of the workspace (B, T, C, F and the section keys):
// each panel folds on its own — the review sidebar (B, a rail), the canvas toolbar (T, a floating
// pill), the comment box (a line by default; C opens, Esc folds), a section of the list or of the
// sidebar by its own key — and F, the focus, folds everything and, pressed again, brings back what
// was. The browser remembers all of it (lib/remembered.ts), so it survives a reload.
//
// One kind of thing folds here: a key — a part, or a section (`section.<its key>`); what each is at
// first is the table `START`. The review panel is not held here: it is the compare store's
// `panelOpen` (L). F reaches it through a link the caller hands in (`PanelLink`), so there is one
// truth for it. Nothing here draws or listens: the chevron's adapter is FoldToggle.tsx, the keys'
// listener fold-keys.ts.
import { useSyncExternalStore } from "react";
import { type Remembered, remembered } from "../lib/remembered";

/** A part that folds on its own: the review sidebar (B), the canvas toolbar (T), the comment box. */
export type FoldPart = "sidebar" | "toolbar" | "composer";

/** What folds: a part, or a section of a list or of the sidebar by the key the section gives. */
export type FoldKey = FoldPart | `section.${string}`;

/** The key of a section: «tasks» → `section.tasks` (its memory: `twinfork.fold.section.tasks`). */
export const sectionKey = (section: string): FoldKey => `section.${section}`;

/** The review panel as F sees it: the compare store owns it (`panelOpen`, L). */
export interface PanelLink {
  readonly folded: boolean;
  setFolded(folded: boolean): void;
}

/** The folds' reads and moves; `subscribe` is the shape React's useSyncExternalStore wants. */
export interface Folds {
  isFolded(key: FoldKey): boolean;
  /** Fold (true) or unfold (false). */
  set(key: FoldKey, folded: boolean): void;
  toggle(key: FoldKey): void;
  /**
   * F: fold the parts and the review panel, holding what they were; pressed again (whatever was
   * unfolded by hand in between), bring back what F holds and hold nothing. No panel on the screen
   * (the portal's start, a status): the parts alone; the panel then counts as open.
   */
  focus(panel?: PanelLink): void;
  subscribe(fn: () => void): () => void;
}

const STATES = ["folded", "open"] as const;
type FoldState = (typeof STATES)[number];

const KEY = "twinfork.fold.";

/** What each part is before the person folds anything; a section is open. */
const START: Record<FoldPart, FoldState> = {
  sidebar: "open",
  toolbar: "open",
  composer: "folded",
};

/** What F folds, in the order of its memory's letters: the parts, then the review panel. */
const FOCUSED = ["sidebar", "toolbar", "composer", "panel"] as const;
type Focused = (typeof FOCUSED)[number];

/** F's memory: one letter per thing it folded, 1 — it was folded; «-» — nothing held. */
const CODES = Array.from({ length: 1 << FOCUSED.length }, (_, n) =>
  n.toString(2).padStart(FOCUSED.length, "0"),
);
const NOTHING = "-";

const subs = new Set<() => void>();
const tell = () => {
  for (const fn of subs) fn();
};

const kept = new Map<FoldKey, Remembered<FoldState, FoldState>>();
const memory = (key: FoldKey) => {
  let r = kept.get(key);
  if (!r) {
    r = remembered<FoldState, FoldState>(`${KEY}${key}`, STATES, START[key as FoldPart] ?? "open");
    r.subscribe(tell);
    kept.set(key, r);
  }
  return r;
};

const held = remembered<string, typeof NOTHING>(`${KEY}focus`, CODES, NOTHING);
held.subscribe(tell);

export const folds: Folds = {
  isFolded: (key) => memory(key).get() === "folded",
  set: (key, folded) => memory(key).set(folded ? "folded" : "open"),
  toggle: (key) => folds.set(key, !folds.isFolded(key)),
  focus(panel) {
    const isFolded = (k: Focused) => (k === "panel" ? (panel?.folded ?? false) : folds.isFolded(k));
    const fold = (k: Focused, folded: boolean) => {
      if (k !== "panel") folds.set(k, folded);
      else panel?.setFolded(folded);
    };
    const was = held.get();
    if (was === NOTHING) {
      held.set(FOCUSED.map((k) => (isFolded(k) ? "1" : "0")).join(""));
      for (const k of FOCUSED) fold(k, true);
    } else {
      for (const [i, k] of FOCUSED.entries()) fold(k, was[i] === "1");
      held.set(NOTHING);
    }
  },
  subscribe(fn) {
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  },
};

/** Whether a part or a section is folded, for a component; re-renders when it changes. */
export function useFold(key: FoldKey): boolean {
  return useSyncExternalStore(folds.subscribe, () => folds.isFolded(key));
}
