// The main thing to do about an item — one answer for every input: the button of its card and of the folded bar, the circle in its
// row, A. What was shown is accepted. What can be shown is gone to, or the agent is asked to show it. What stands in a block under
// the cards is accepted with the whole block («Nothing differs») or read («Cannot be shown»). Read off the store's state, so a key
// knows it with the panel folded and no card drawn. `takeAct` does it.
import { type EditRow, editRows } from "../../../compare/edit-rows.js";
import { pickedEdit, wordsGoTo } from "../../../compare/rows.js";
import { pileOf } from "../../../review/pile-rule.js";
import { isEdit } from "../../../review/subject.js";
import { verdictOf } from "../../../review/thread.js";
import type { EditSubject, ReadRow, SameRow } from "../../../review/types.js";
import type { ScenarioInfo } from "../../../scenarios/format.js";
import { EDIT_WORDS } from "../../../text/edit-words.js";
import { GATE } from "../../../text/pile-words.js";
import { LADDER_WORDS } from "../../../text/place-words.js";
import type { ReviewState } from "../../keeper";
import { aroundOf, wayOf } from "./edit-way";
import { type Going, ladderOf, nothingSeen, type Rung } from "./ladder";
import type { CompareActions, CompareState } from "./model";
import { taking } from "./panel/pile-lines";
import { firstOf, placesOfEdit, pressedFrom, pressFrom, searchesOf } from "./places-view";
import { attempt, lineOf } from "./review/refusal";
import { editsOf, nextUnseen, waitsForAgent } from "./review/state";
import { isGoing } from "./review/unseen";
import { playOne } from "./scenarios/runs";

export type MainAct =
  | { kind: "accept" }
  /** Its page is on the way: it may show in a moment, and is accepted then. */
  | { kind: "wait" }
  | { kind: "go"; uid: string; way: Going }
  /** A ready comment to the agent; it goes with «Send back». */
  | { kind: "ask"; uid: string; text: string }
  /** The person shows the way: R's, not A's. */
  | { kind: "record"; uid: string }
  /** The whole of «Nothing differs», of which the item is a row; `accepted` — taken back. */
  | { kind: "accept-same"; ids: string[]; accepted: boolean }
  | { kind: "read" }
  /** The person's comment on it, and on each row of its block, is the agent's to answer: the next one is theirs. */
  | { kind: "with-agent" }
  | { kind: "none" };

const ACCEPT: MainAct = { kind: "accept" };
const NONE: MainAct = { kind: "none" };

/** The row an edit is in one of the blocks; null — it is a card. */
export type BlockRowOf = { pile: "same"; row: SameRow } | { pile: "read"; row: ReadRow } | null;

/**
 * The keeper's row of it. In a branch told as reasons the blocks are of its changes, and an edit of Twinfork's own list — a check
 * under them — stands in none: its row is made by the same rule, for its words.
 */
export function blockRowOf(review: CompareState["review"], uid: string): BlockRowOf {
  const same = review?.readiness.same.find((r) => r.id === uid);
  if (same) return { pile: "same", row: same };
  const read = review?.readiness.reads.find((r) => r.id === uid);
  if (read) return { pile: "read", row: read };
  const item = review?.review.items.find((i) => i.id === uid);
  const pile = item && pileOf(item);
  if (!item || (pile?.pile !== "same" && pile?.pile !== "read")) return null;
  const row = { id: uid, name: item.subject.label };
  return pile.pile === "same"
    ? { pile: "same", row: { ...row, by: pile.by, accepted: verdictOf(item) === "accepted" } }
    : { pile: "read", row: { ...row, why: pile.why, read: false } };
}

/** An edit as the list has it on the page in front; undefined — the review has no such edit. */
export function rowOfEdit(s: CompareState, uid: string): EditRow | undefined {
  const index = editsOf(s.review);
  if (!index) return undefined;
  const { here, next } = editRows(s.entries, index, s.path, undefined, s.alone, s.landed);
  return [...here, ...next].find((r) => r.uid === uid);
}

/** The rung of the ladder the card of an edit to be shown stands on. */
export function rungOf(
  row: EditRow,
  s: CompareState,
  asked: boolean,
  scenarios: readonly ScenarioInfo[],
): Rung {
  const mine = placesOfEdit(s.places, row.uid);
  const walk = nothingSeen(row.edit)
    ? pressedFrom(s.places, pressFrom(mine, firstOf(s)))
    : undefined;
  return ladderOf({
    way: wayOf(row, aroundOf(s, scenarios)),
    search: searchesOf(mine),
    pressing: walk?.state === "looking",
    agent: s.agent,
    asked,
    canRecord: !s.recording,
  });
}

/** `about` — an item, or a difference of an edit: the act is the edit's. `scenarios` — the branch's, for the agent's own way. */
export function mainActOf(
  s: CompareState,
  about: string,
  scenarios: readonly ScenarioInfo[] = [],
): MainAct {
  const uid = wordsGoTo(s.review?.review, s.selection, about);
  const item = s.review?.review.items.find((i) => i.id === uid);
  if (!s.review || !item || !isEdit(item.subject)) return ACCEPT;
  const { same, reads } = s.review.readiness;
  if (reads.some((r) => r.id === uid)) return { kind: "read" };
  const ofSame = same.find((r) => r.id === uid);
  if (ofSame) return sameAct(s.review, ofSame.accepted);
  const pile = pileOf(item)?.pile;
  if (pile === undefined || pile === "shown") return ACCEPT;
  // Of a block, and in none of the screen's: Twinfork's own list under the changes the agent told.
  if (pile !== "to-show") return NONE;
  const row = rowOfEdit(s, uid);
  if (!row) return NONE;
  // It is on screen, and the keeper is about to hear it.
  if (row.here || isGoing(s)) return { kind: "wait" };
  const rung = rungOf(row, s, verdictOf(item) === "remark", scenarios);
  if (rung.kind === "open") return { kind: "go", uid, way: rung.way };
  if (rung.kind === "ask" && !rung.asked)
    return { kind: "ask", uid, text: LADDER_WORDS.askNote(item.subject.label) };
  if ((rung.kind === "connect" || rung.kind === "quiet") && rung.record)
    return { kind: "record", uid };
  return NONE;
}

/** The one accept of the block, or — of an accepted row — its taking back. */
function sameAct({ review, readiness: { same } }: ReviewState, accepted: boolean): MainAct {
  if (accepted) return { kind: "accept-same", ids: same.map((r) => r.id), accepted };
  const item = (id: string) => review.items.find((i) => i.id === id);
  const ids = taking(same.map((r) => ({ ...r, waits: waitsForAgent(item(r.id)) }))).map(
    (r) => r.id,
  );
  return ids.length ? { kind: "accept-same", ids, accepted } : { kind: "with-agent" };
}

/** What is asked of the agent about a row that cannot be shown, by why it cannot. */
export function askTextOf(edit: EditSubject, { why }: Pick<ReadRow, "why">): string {
  if (why.is === "nowhere") return LADDER_WORDS.nowhereNote(edit.label, why.nowhere?.how ?? "code");
  if (why.is === "missed") return LADDER_WORDS.askFixNote(edit.label, why.scenario);
  return LADDER_WORDS.askNote(edit.label);
}

/** The comment that asks the agent to show it, or to say why it cannot be shown. */
export const asking = (text: string) =>
  ({ type: "remark", text, fix: true, ask: "proof" }) as const;

/** Go the way to an edit: the steps are taken for the person, but the one left to them — this is their press. */
export function goWay(uid: string, way: Going, actions: CompareActions): void {
  if (way.kind === "agent") void playOne({ name: way.scenario }, "all", actions);
  else if (way.kind === "pressed" && way.way.kept) actions.walkTo(uid, way.way.path, way.way.steps);
  // Choosing the edit goes there, whichever input chooses it (controller.ts `select`).
  else actions.select(uid);
}

/**
 * The item to go to once `from` is decided: the next in the list's order still to decide, round to the top. `done` — decided with
 * it. A row that is read is decided too, though it has no verdict.
 */
export function nextToDecide(
  s: CompareState,
  from: string,
  done: readonly string[] = [],
): string | null {
  const read = s.review?.readiness.reads.flatMap((r) => (r.read ? [r.id] : [])) ?? [];
  const skip = new Set([from, ...done, ...read]);
  const passed = new Set<string>();
  let uid: string | null = from;
  while (uid !== null && !passed.has(uid)) {
    passed.add(uid);
    uid = nextUnseen(s.entries, s.review, uid, s);
    if (uid !== null && !skip.has(uid)) return uid;
  }
  return null;
}

/** Do it; `about` — whose line says a refusal. false — refused, or nothing was there to do. */
export async function takeAct(
  act: MainAct,
  about: string,
  s: CompareState,
  actions: CompareActions,
): Promise<boolean> {
  const line = lineOf("item", about);
  const refuse = (words: string) => attempt(line, () => Promise.reject(new Error(words)));
  switch (act.kind) {
    case "accept":
      return attempt(line, () => actions.accept(about));
    case "wait":
      return refuse(EDIT_WORDS.onTheWay);
    case "go":
      goWay(act.uid, act.way, actions);
      return true;
    case "ask":
      return attempt(line, () => actions.say(act.uid, asking(act.text)));
    case "record":
      actions.pointDecision("accept", act.uid);
      return false;
    case "accept-same":
      return acceptBlock(act.ids, !act.accepted, about, s, actions);
    case "read":
      return readOn(about, s, actions);
    case "with-agent": {
      const next = nextToDecide(s, about);
      if (next) actions.select(next);
      return true;
    }
    case "none":
      return refuse(GATE.notShown);
  }
}

/** The one accept of «Nothing differs»; the person who stood on a row of it goes on, as after any accept. */
export async function acceptBlock(
  ids: readonly string[],
  on: boolean,
  about: string,
  s: CompareState,
  actions: Pick<CompareActions, "acceptSame" | "select">,
): Promise<boolean> {
  const taken = await attempt(lineOf("item", about), () => actions.acceptSame(ids, on));
  const inHand = pickedEdit(s.selection);
  const last = ids.at(-1);
  const onRow = !!inHand && (ids.includes(inHand) || inHand === about);
  if (!taken || !on || !onRow || !last) return taken;
  const next = nextToDecide(s, last, ids);
  if (next) actions.select(next);
  return true;
}

/**
 * The one button of «Cannot be shown»: with no unread row in hand it takes the first one; else that one is read, and the next is
 * taken — of the block, then of the whole list.
 */
export async function readOn(
  about: string,
  s: CompareState,
  actions: Pick<CompareActions, "markRead" | "select">,
): Promise<boolean> {
  const left = s.review?.readiness.reads.flatMap((r) => (r.read ? [] : [r.id])) ?? [];
  const inHand = pickedEdit(s.selection);
  const at = inHand === null ? -1 : left.indexOf(inHand);
  if (inHand === null || at < 0) {
    const first = left[0] ?? nextToDecide(s, about);
    if (first) actions.select(first);
    return first !== null;
  }
  if (!(await attempt(lineOf("item", about), () => actions.markRead([inHand], true)))) return false;
  const next = left[at + 1] ?? left.find((u) => u !== inHand) ?? nextToDecide(s, inHand);
  if (next) actions.select(next);
  return true;
}
