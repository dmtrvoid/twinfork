// The versions diverged (src/compare/diverged.ts): the words of the
// line over the site and of the card over the items. A leaf: plain strings; the screen decides when they are there.
import { counted } from "./labels.js";

export const DIVERGED = {
  title: (step: string) => `The versions diverged at ${step}`,
  /** The click was on an element only one version has (`missing`): what it opened is that version's alone. */
  newTitle: (step: string, acted: string) => `${cap(step)} — only in ${acted}`,
  /**
   * `missing` — the idle version has no such element; `unrepeated` — why it did not repeat the click at all. Neither —
   * it repeated it and nothing came of it: only then «did nothing».
   */
  body: (acted: string, idle: string, hidden: number, missing = false, unrepeated?: string) =>
    (missing
      ? `${cap(idle)} has no such element — it is new in ${acted}, so the two show different states now. `
      : unrepeated
        ? `It changed the page in ${acted}; ${idle} did not repeat it: ${unrepeated}. The two show different states now. `
        : `It changed the page in ${acted} and did nothing in ${idle}: the two show different states now. `) +
    (hidden
      ? `${counted(hidden, "difference", "differences")} since are its consequences — not counted.`
      : "What differs from here on is its consequence — not counted."),
  aligningTitle: (idle: string) => `Click in ${idle} to align the versions`,
  aligningBody: (idle: string, acted: string) =>
    `Your next click in ${idle} is not repeated in ${acted}: bring ${idle} to the state ${acted} shows.`,
  /** The card's one button, on the frame of the version that did not follow. */
  align: (idle: string) => `Point to it in ${idle}`,
  cancel: "Cancel",
  /** The card on the lagging frame: its title, and the one line of why. */
  lagTitle: (idle: string) => `${cap(idle)} didn't follow`,
  lagReason: (idle: string, missing = false, unrepeated?: string, typing = false) =>
    missing
      ? `${cap(idle)} has no such element.`
      : unrepeated
        ? `${cap(unrepeated)}.`
        : `The ${typing ? "keys" : "click"} did nothing in ${idle}.`,
  /** The tag over the frame while the person points: «“Me”» — the element's name from the step, none — «place». */
  /** Under the card's button: what it does not do for the person. */
  lagHint: (idle: string, thing?: string, typing = false) =>
    typing
      ? `Then type it in ${idle} yourself — Twinfork could not repeat it there.`
      : `Then click the same ${thing ?? "place"} in ${idle} yourself — Twinfork could not repeat it there.`,
  clickSameHere: (thing?: string, typing = false) =>
    typing ? "Type the same here" : `Click the same ${thing ?? "place"} here`,
  /** To the step's card, where what was found since waits as its tree. */
  toStep: "Under the step ›",
  reload: "or reload both pages",
  /** The label at the click on the branch frame while the click on an element the branch added is the step in force. */
  clickTag: "your click · new in branch",
  card: "Versions diverged",
  notItem: "not a review item",
  step: "Step",
  idle: (idle: string) => `In ${idle}`,
  idleSays: (missing = false, unrepeated?: string) =>
    missing ? "has no such element" : unrepeated ? "did not repeat it" : "did nothing",
  since: "Differs since",
  startTitle: "The branch opens this page with another choice made",
  startBody: (chosen: string, hidden: number) =>
    `Before any step of yours the versions differ in what is chosen: ${chosen}. ` +
    (hidden
      ? `${counted(hidden, "difference", "differences")} on the page are its consequences — not counted.`
      : "What differs from it is its consequence — not counted."),
  sameStart: (idle: string) => `Compare from the same start: click in ${idle}`,
  startCard: "Different start",
  chosen: "Chosen",
  input: (label: string, base: string, branch: string) => `${label}: ${base} → ${branch}`,
  group: (hidden: number) => `Since then — ${counted(hidden, "difference", "differences")}`,
  groupTail: "not counted, cannot be accepted: two different states compared",
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A parting that is a field's check —
 * in the field's item, what each version does with the click.
 */
export const DIVERGED_CHECK = {
  /** «click “Add expense” with “Title” empty:». */
  head: (step: string, field: string, empty: boolean) =>
    `${step.charAt(0).toUpperCase()}${step.slice(1)} with ${field} ${empty ? "empty" : "invalid"}:`,
  /** The version whose page answered the click: what it drew since. */
  acted: (what: readonly string[]) =>
    what.length ? `the page answers it itself — ${what.join(", ")}` : "the page answers it itself",
  idle: (message: string) =>
    `the browser stops the form with its own hint “${message}” — the page's code is not reached`,
  since: (n: number) => `${counted(n, "difference", "differences")} after this click — this item's`,
};
