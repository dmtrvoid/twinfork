// Which pile an edit of the branch stands in — shown or to be shown (a card of its own), «Nothing differs» (one accept for all of
// them), «Cannot be shown» (read, never accepted) — and what an earlier accept is worth by that rule. Apart from piles.ts: the
// verdict of an item (thread.ts) stands on it, and piles.ts reads verdicts. Pure.
import { namesTest, readCannot } from "../reasons/cannot.js";
import { sawOnly } from "./signature.js";
import type {
  AgentReply,
  EditSubject,
  PersonVerdict,
  Pile,
  ReadWhy,
  ReviewItem,
  Subject,
} from "./types.js";

/** Its page has what the comparison does not read (a canvas, a frame): that nothing of it was found there says nothing. */
const isUnread = (s: EditSubject): boolean => !!s.unread?.length;

/**
 * Of it something was before the person: a difference, a screen only the branch has, or — on a page the comparison does not read
 * whole — the place the agent's steps lead to: there the person's eyes are all there is.
 */
const wasOnScreen = (s: EditSubject): boolean =>
  s.shown.length > 0 ||
  s.been === true ||
  !!s.alone ||
  !!s.led ||
  s.maybe.length > 0 ||
  (isUnread(s) && !!s.checks?.length && !s.notReached);

/** The agent's last answer on the item; «taken» is none. */
export const answerOn = (item: ReviewItem): AgentReply | undefined =>
  item.thread.filter((m) => m.from === "agent" && m.type !== "taken").at(-1) as
    | AgentReply
    | undefined;

/**
 * The agent's last answer on the edit, when it is «cannot be shown» and of this code: the commit it came with may have changed
 * the edit, a later one leaves the answer behind.
 */
function cannotOf(item: ReviewItem, s: EditSubject): ReadWhy | null {
  const reply = answerOn(item);
  if (reply?.cannot === undefined) return null;
  if ((item.changedIn ?? 0) > reply.round + 1) return null;
  const read = readCannot(reply.cannot);
  if (!read.ok) return null;
  const { cannot } = read;
  return {
    is: "cannot",
    cannot,
    ...(namesTest(cannot, s.testsDiffer) ? { testHolds: true as const } : {}),
  };
}

/**
 * The first that holds. «To show» is what is left: an edit goes among those that cannot be shown by a fact alone, so that the
 * list does not jump while Twinfork still looks for it or its tests run. null — it is no edit, or one that cannot change the app.
 */
export function pileOf(item: ReviewItem): Pile | null {
  const s = item.subject;
  if (s.kind !== "edit" || s.tier === "basket") return null;
  const read = (why: ReadWhy): Pile => ({ pile: "read", why });
  if (s.tier === "nothing")
    return read({ is: "nowhere", ...(s.nowhere ? { nowhere: s.nowhere } : {}) });
  if (wasOnScreen(s)) return { pile: "shown" };
  const cannot = cannotOf(item, s);
  if (cannot) return read(cannot);
  const check = s.checks?.[0];
  // Nothing differs on screen, and the tests say it behaves otherwise: «the same» would be false.
  if (s.testsDiffer?.length && (s.drawn || (check !== undefined && !s.notReached)))
    return read({ is: "tests-differ", tests: s.testsDiffer });
  // Red on base's code, and why is not known: the code that ran on the pages says nothing against it.
  if (s.testsUnclear?.length && (s.drawn || (check !== undefined && !s.notReached)))
    return read({ is: "tests-silent", red: s.testsUnclear });
  if (s.tested?.length) return { pile: "same", by: [{ how: "tests", names: s.tested }] };
  // That its page looks the same is no proof, and that nobody found it is no sign it cannot be shown: the agent is asked for steps.
  if (isUnread(s) && check === undefined) return { pile: "to-show" };
  if (s.checks?.length && s.drawn) return { pile: "same", by: [{ how: "check", names: s.checks }] };
  if (s.drawn) return { pile: "same", by: [{ how: "ran", names: s.looked ?? [] }] };
  if (check !== undefined && s.notReached) return read({ is: "missed", scenario: check });
  if (check !== undefined) return read({ is: "reach-unknown", scenario: check });
  if (s.sought) return read({ is: "no-way" });
  return { pile: "to-show" };
}

/** What a proof said no longer holds: a difference was found since, or the tests differ. */
export const contradicted = (s: EditSubject): boolean =>
  s.shown.length > 0 || !!s.testsDiffer?.length;

// The notes the rule below tells accepts by. Every other reader takes them from by-eye.ts, which stands on verdicts, as this cannot.
/** On a file's accept given without looking («Accept without viewing»): no button gives one now. */
export const BLIND_NOTE = "refactoring, nothing on screen";
/**
 * On an accept given by «I checked these N myself» of the merge dialog: places the screen cannot prove (touch, a phone, another
 * browser, a timer) the person tried on their own — the review's record and `feedback.md` say it so.
 */
export const OWN_CHECK_NOTE = "checked by the person";
/** On an accept an edit took over from what it was seen by (review/settle.ts). */
export const TAKEN_OVER_NOTE = "accepted as its differences were";

/** Where an edit stood with nothing in place of a look, by the rule of the accepts written before piles were. */
const NO_LOOK: ReadonlySet<ReadWhy["is"]> = new Set(["missed", "no-way"]);
function hadNoLook(s: EditSubject): boolean {
  // The card sent the person to look for themselves, and they accepted what they saw.
  if (isUnread(s)) return false;
  const pile = pileOf({ id: s.uid, subject: s, files: [], seenIn: 0, thread: [] });
  return pile?.pile === "to-show" || (pile?.pile === "read" && NO_LOOK.has(pile.why.is));
}

/** An accept of an earlier Twinfork given without a look: it is read as «read». */
export function wasBlind(accept: PersonVerdict, s: Subject): boolean {
  if (accept.proof) return false;
  if (accept.note === BLIND_NOTE) return true;
  // The person tried it on their own.
  if (s.kind !== "edit" || accept.note === OWN_CHECK_NOTE) return false;
  const vals = accept.vals ?? [];
  // It signed answers of the server and nothing else, of an edit that draws an element: no look at that one.
  const answersOnly = sawOnly(vals, s.answered?.map((a) => a.uid) ?? []);
  if (accept.seen !== undefined) return !accept.seen || (answersOnly && hadNoLook(s));
  // Taken over from what the edit was seen by before accepts kept `seen`: those were looked at, or said otherwise.
  if (accept.note === TAKEN_OVER_NOTE) return false;
  return (!vals.length || answersOnly) && hadNoLook(s);
}
