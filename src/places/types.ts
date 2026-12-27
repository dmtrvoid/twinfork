// Where an edit shows, as the keeper tells the screen: the places of each edit — an address template or a screen with no
// address —, what is known of their records, and the search for the record it shows on. Shapes only.
import type { PlaceSource, Untold } from "../branchmap/edit-places.js";
import type { Screen } from "../branchmap/screens.js";
import type { Entry } from "../compare/list.js";
import type { DrawnComponent, DrawnElement } from "../compare/protocol.js";
import type { LedBy } from "../review/types.js";
import type { Kept, PressStep } from "./press.js";

/** A page of a place: its address and what a link to it says («Website»); "" — no link was seen. */
export interface Instance {
  path: string;
  text: string;
}

/**
 * Why a record opened out of sight says nothing: a version asks to sign in, answers with an error, did not draw in time, or
 * the page tried to write as it opened — it was stopped, and what it shows is not what it shows a person.
 */
export type Unread = "sign-in" | "error" | "slow" | "writes";

export type SearchState =
  /** Records are being opened. */
  | "looking"
  /** The portion is over, or the search found it on the way. */
  | "done"
  /** Stopped: by the person, by a new commit of the branch, by the screen that went away. */
  | "stopped";

/** The search for the record of a place an edit shows on. */
export interface RecordSearch {
  state: SearchState;
  /** Records opened in both versions and compared. */
  looked: number;
  /** Of those, where the edit shows: the first is the one to name. */
  shows: Instance[];
  /** Of those, where something differs that may be this edit's or another's: not a proof. Absent — none. */
  maybe?: Instance[];
  /** Records that said nothing, by why. Absent — none. */
  unread?: Partial<Record<Unread, number>>;
  /** The records have tabs no link leads to: the search presses nothing, so what is behind them was not looked at. Absent — none. */
  tabs?: true;
  /** There is more to open: records known and not opened, or pages of the list not read yet. */
  more: boolean;
}

/** Why a place is not searched: one page alone; its address acts as it opens («/logout»). */
export type NoSearch = "one-page" | "acts";

export interface EditPlace {
  /** What the search is asked by: «web␟/projects/:id». */
  key: string;
  /** The web app it is of (its config service). */
  app: string | null;
  template: string;
  /** Other addresses of the same page: `/about` of `/about.html`. */
  also?: string[];
  source: PlaceSource;
  screen?: Screen;
  /** Records of it known so far by links and pages opened; 1 — an address with no parameter. */
  known: number;
  /** What its records are called in the address: «projects». Absent — the address has no such word. */
  noun?: string;
  /** Where the edit's difference was on the person's screen. Absent — not yet. */
  shownOn?: Instance;
  /** Opened by the person on this commit in both versions, and the edit did not show: the last of them. */
  notOn?: Instance;
  /** A page of it to open; absent — none is known yet. */
  example?: Instance;
  /** Absent — nobody asked. */
  search?: RecordSearch;
  noSearch?: NoSearch;
}

export interface EditPlaces {
  /** The edit, as the review knows it (`EditSubject.uid`). */
  uid: string;
  places: EditPlace[];
  /** It stands above every page of the app: any address shows it. */
  everywhere?: { screen?: Screen };
  /** What the code does not tell of it: never guessed. Empty — all is told. */
  untold: Untold[];
  /** The way to it by buttons; absent — none was found, or none was looked for. */
  way?: PressedWay;
}

/** A way to an edit by the app's buttons: found by pressing them out of sight. */
export interface PressedWay {
  app: string | null;
  /** The address it starts at. */
  path: string;
  steps: PressStep[];
  /** The last button is left to the person, and why: what is behind it nobody looked at. Absent — the edit was there. */
  kept?: Kept;
  /** What told the edit where no element and no difference of its own did. Absent — one did. */
  by?: LedBy;
}

/** The walk through the app by its buttons, from one address. */
export interface PressSearch {
  /** The branch's commit it walks. */
  sha: string;
  app: string | null;
  path: string;
  state: SearchState;
  /** Buttons pressed. */
  tried: number;
}

export interface SaidWord {
  file: string;
  text: string;
}

/** What a press out of sight showed, for the keeper to say whose change it is. */
export interface PressLook {
  steps: PressStep[];
  /** What differs between the versions there. */
  entries: Entry[];
  /** What the branch drew that base has nothing of. */
  alone: { components: DrawnComponent[]; elements: DrawnElement[] };
  /** Words base does not show, each with the file (as served) of the component that draws it. */
  words?: SaidWord[];
  /** Pieces of the branch's changed code that ran at the last button, when what came of it differs (`Pressed.ran`). */
  ran?: string[];
  /** The last button was kept from what it does. */
  kept?: Kept;
  /** The file that button's element is written in, as served. */
  file?: string;
}

/** The keeper's answer, `GET places`, and its event «places». */
export interface PlacesReply {
  /** The branch's commit it is of. */
  sha: string;
  edits: EditPlaces[];
  /** The walks by buttons, one an address. Absent — none yet. */
  pressed?: PressSearch[];
}

/** What a task said: the links of its page, and — of a record — what differs between the versions, or why it says nothing. */
export interface TaskDone {
  n: number;
  links: Instance[];
  entries?: Entry[];
  unread?: Unread;
  /** The page has a tab that is not a link and not the one open. */
  tabs?: true;
}

/** What the screen that searches is to open next, in both versions, out of sight. */
export type SearchTask =
  /** A page that may link to records: only its links are asked for. */
  | { kind: "list"; place: string; app: string | null; path: string; n: number }
  | { kind: "look"; place: string; app: string | null; path: string; n: number };
