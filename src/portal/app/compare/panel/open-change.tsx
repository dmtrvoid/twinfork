// The open change of a branch told as reasons: which one it is, what of it is on screen, and everything that is done on it — by
// its card (Reasons.tsx), by the folded panel's rail and bar (RailChanges.tsx, Panel.tsx), by the buttons under the lens and by
// the keys (reason-mode.ts). It is of the pair, not of the list that draws it: the panel folded, the change stays open. Opening one
// plays its steps in both versions by itself (beyond the change in the branch alone); once it was shown (shown-of.ts), «Accept» (A)
// takes it whole — with the code it needs —, a comment sends it to the agent, and either opens the next one still to decide. A change
// that cannot be shown, or is the same in both versions, is opened as any other, and stands as a row of its block (PileBlocks.tsx).
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { canPlay } from "../../../../compare/answering.js";
import { hasLens } from "../../../../compare/list.js";
import type { Place } from "../../../../compare/look-entry.js";
import { partOf, partUid, type SeatBox } from "../../../../compare/parts-here.js";
import type { ElementBoxes } from "../../../../compare/session.js";
import { commandsOf, sameCommand } from "../../../../compare/steps.js";
import { codeOf, piecesNamed } from "../../../../reasons/code-of.js";
import { allKeys, partKeys } from "../../../../reasons/key.js";
import type { Reason, ReasonsFile } from "../../../../reasons/types.js";
import { withWays } from "../../../../reasons/way.js";
import { filesOf } from "../../../../review/change-code.js";
import {
  changesOf,
  mergedChanges,
  newestAccept,
  notesByChange,
  reopenedBy,
} from "../../../../review/changes.js";
import { decisionOf, ownLines, piecesOf } from "../../../../review/note-about.js";
import { linesNow } from "../../../../review/note-lines.js";
import { isAnswered, type Said, saidOf } from "../../../../review/notes.js";
import { acceptedNow, standOf } from "../../../../review/told.js";
import type { LinesAt, Round } from "../../../../review/types.js";
import { BRANCH_UID } from "../../../../review/uid.js";
import { offPage, type ResultLine } from "../../../../scenarios/replay-types.js";
import { COMMAND_WORDS } from "../../../../text/command-words.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { seededPoint } from "../../../../types.js";
import { keeper } from "../../../keeper";
import { modalLayerOpen } from "../../shell/layers";
import { isAutoLens, useLensAdds } from "../auto-lens";
import { useIsWide } from "../hooks";
import { openLens } from "../lens-view";
import { canDecide, useCompare } from "../model";
import { dropPage, keepPage } from "../page-keep";
import { useSay } from "../review/ItemActions";
import {
  attempt,
  clearRefusal,
  isAbout,
  lineOf,
  refusalNow,
  useRefusal,
  useRefusalNow,
} from "../review/refusal";
import { useReviewView } from "../review/state";
import { playMark } from "../scenarios/autoplay";
import { type RowWork, rowWork } from "./agent-work";
import { ChangeThread } from "./ChangeThread";
import {
  type About,
  CommentBox,
  type Draft,
  decisionIn,
  linesIn,
  NOTHING_TYPED,
  type SaidText,
} from "./CommentBox";
import { rowSaid } from "./change-notes";
import { Decided } from "./Decided";
import type { PartLine } from "./PartsList";
import type { ReadBlock, SameBlock } from "./PileBlocks";
import { type CommandsOf, notReached, type ReasonCardProps, wayWords } from "./ReasonCard";
import { useBlockRows, useReasonBlocks } from "./reason-blocks";
import {
  type ChangeKey,
  setChangeKeys,
  setChangeOpener,
  setChangesAccepted,
  setCodePick,
  setLeftOpens,
  setNewPlace,
  setNotesInCards,
  setPartHands,
  setReasonLens,
  setShownChanges,
  setSiteDecision,
  setSiteHands,
  setTold,
} from "./reason-mode";
import {
  allShown,
  type Main,
  mainOf,
  mainOfPart,
  partShownOf,
  type Shown,
  shownOf,
  type Target,
} from "./shown-of";
import { useCommands } from "./use-commands";

/** One for every drawing before the review is told. */
const NO_ROUNDS: readonly Round[] = [];

/** The commands on the ways of a change, its parts' too. */
const commandsOn = (r: Reason) =>
  commandsOf([r, ...(r.parts ?? [])].flatMap((x) => x.scenario?.steps ?? []));
/** A change that runs a command, itself or in a part: it is played as the person presses, never by itself. */
const byPress = (r: Reason | undefined): boolean => !!r && commandsOn(r).length > 0;

/** The name a reason's or a part's way is played under: the verdict's key. */
const runName = (r: Pick<Reason, "name">, ...at: number[]) =>
  `${at.map((i) => i + 1).join(".")}. ${r.name}`;

/** A change of the list, as every place that lists them draws it: the panel, the folded rail, the bar. */
export interface ChangeRow {
  key: string;
  /** Its number, from 1. */
  n: number;
  name: string;
  open: boolean;
  /** Where it stands: a card of its own, or a row of a block under the cards (src/review/piles.ts). */
  pile: "card" | "same" | "read";
  accepted: boolean;
  /** Of what cannot be shown: the person has read it. */
  read: boolean;
  /** Nothing is left to decide on it. */
  settled: boolean;
  /** What was said on it or on a part of it, and whose turn it is; null — nothing. */
  said: Said | null;
  /** The word in place of that while a turn of the agent runs; null — it says nothing more. */
  work: RowWork | null;
  /** The steps do not bring to it. */
  missed: boolean;
}

export interface OpenChange {
  /** The telling; null — there is none, or it has not come. */
  file: ReasonsFile | null;
  /** Why the telling could not be read. */
  broken: string | null;
  /** As they stand on the screen: the cards, then the rows of the two blocks. */
  rows: readonly ChangeRow[];
  /** The open one as its card draws it; null — none is open, or the open one is a row of a block. */
  card: ReasonCardProps | null;
  /** The block «Nothing differs», and the block of what cannot be shown; null — the branch has none. */
  same: ComponentProps<typeof SameBlock> | null;
  reads: ComponentProps<typeof ReadBlock> | null;
  /** Around those blocks: the row in hand is brought in sight. */
  blocksAt: RefObject<HTMLDivElement | null>;
  /** Where that card stands, while the list draws it: brought in sight as it grows. */
  cardAt: RefObject<HTMLDivElement | null>;
  allDecided: boolean;
  /** A press is on its way to the review: what follows from «all accepted» waits for its answer. */
  saving: boolean;
  /** Opens change `n`. */
  open(n: number): void;
  /** The change after the open one, or before it. */
  step(by: 1 | -1): void;
}

const Open = createContext<OpenChange | null>(null);

/** Around every shape of the panel, the folded ones too. */
export function OpenChangeProvider({ children }: { children: ReactNode }) {
  return <Open.Provider value={useOpenChangeOf()}>{children}</Open.Provider>;
}

export function useOpenChange(): OpenChange {
  const of = useContext(Open);
  if (!of) throw new Error("no open change here: outside the panel");
  return of;
}

function useOpenChangeOf(): OpenChange {
  const { state, actions } = useCompare();
  const hash = state.view?.hash;
  // A new commit of the branch is a new round: its reasons are read anew, and the one in focus plays on the new frames.
  // A commit of only the reasons themselves is no round: the keeper says it (`reasonsRev`), and they are read again.
  const sha = state.view?.sides.branch.sha;
  const rev = state.reasonsRev;
  const [file, setFile] = useState<ReasonsFile | null>(null);
  /** The commit `file` was read at: a reason never plays the steps of the round before. */
  const [readAt, setReadAt] = useState<string | null>(null);
  /** The changes, by index, that open by their first part's way (`withWays`): what shows the change shows that part. */
  const [lent, setLent] = useState<ReadonlySet<number>>(new Set());
  /** The name of the reason in focus: a new round keeps the person on it while it is still to be decided. */
  const inFocus = useRef<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  /**
   * What of the open one a comment is being written on: the whole of it, or a part by its number; null — nothing. The box is in the
   * lens while the lens stands on that very thing, else in the card.
   */
  const [box, setBox] = useState<"whole" | number | null>(null);
  /** The strip with the code of the open change is under the site: what opens next is shown in it too. */
  const codeOpen = state.changeCode !== null;
  /** The part on a screen of its own that was shown last: decided on its row, as the one chosen on this screen. */
  const [shownPart, setShownPart] = useState<number | null>(null);
  const { say, error: notSaid, busy } = useSay();
  /**
   * What of the open change its comment is about: lines pressed in the code under the site, a decision of the agent pressed in the
   * card; null — the whole of it.
   */
  const [about, setAbout] = useState<About | null>(null);
  const picked = linesIn(about);
  /** What is typed on a change or a part and not saved, by its key: it waits there while the person looks at another. */
  const drafts = useRef(new Map<string, Draft>());
  const draftOn = (key: string): Draft => {
    const have = drafts.current.get(key) ?? { current: NOTHING_TYPED };
    drafts.current.set(key, have);
    return have;
  };
  const view = useReviewView();
  const round = view?.round ?? null;
  const rounds = view?.rounds ?? NO_ROUNDS;
  /** Pressed and not answered yet, by key: accepted, or taken back. The screen goes on at once, the review follows. */
  const [pressed, setPressed] = useState<
    ReadonlyMap<string, { on: boolean; press: number; at: string }>
  >(new Map());
  const presses = useRef(0);
  const waiting = useRef(pressed);
  waiting.current = pressed;
  const reviewed = state.review?.review;
  const accepted = useMemo<ReadonlySet<string>>(() => {
    // As the count has it: accepted with «Nothing differs», a change is not once a difference of it was found (review/told.ts).
    const now = reviewed && file ? acceptedNow(reviewed, file) : new Set<string>();
    for (const [key, { on }] of pressed)
      if (on) now.add(key);
      else now.delete(key);
    return now;
  }, [reviewed, file, pressed]);
  const taken = useRef(accepted);
  taken.current = accepted;
  /** What the open change plays by itself once for (`playMark`); null — the commit or the review is not there yet. */
  const playsAs = playMark(hash ?? "", sha, state.review?.review ?? null);
  /** The mark the open change was played under; null — it has just opened. */
  const played = useRef<string | null>(null);
  /** The verdict a reason had when its way was started again: of the walk before, it places nothing. */
  const before = useRef<ResultLine | undefined>(undefined);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `rev` is the trigger
  useEffect(() => {
    if (!hash) return;
    let alive = true;
    keeper.review
      .reasons(hash)
      .then((r) => {
        if (!alive) return;
        const ok = "version" in r ? { ...r, reasons: withWays(r.reasons) } : null;
        setFile(ok);
        if ("version" in r)
          setLent(
            new Set(
              r.reasons.flatMap((x, i) => (!x.scenario && ok?.reasons[i]?.scenario ? i : [])),
            ),
          );
        setReadAt(sha ?? null);
        setBroken(ok ? null : ((("error" in r && r.error) || null) ?? null));
        setTold(ok ? hash : null);
        if (!ok) return;
        const same = changesOf(ok).find(
          (c) => !c.part && c.reason.name === inFocus.current && !taken.current.has(c.key),
        );
        setFocus(same ? same.n - 1 : null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hash, sha, rev]);

  // The key of every reason and part, once a file: each is a hash of its code, asked for many times a render.
  const changes = useMemo(() => changesOf(file), [file]);
  const keyOf = useMemo(() => {
    const keys = new Map<object, string>(changes.map((c) => [c.part ?? c.reason, c.key]));
    return (x: Pick<Reason, "fragments">) => keys.get(x) ?? "";
  }, [changes]);
  // What was said on each change and part; what waits for the agent is decided until it answers, or the commit after it had them comes.
  const branchNotes = view?.branchNotes;
  const notesOn = useMemo(() => notesByChange(branchNotes ?? [], changes), [branchNotes, changes]);
  const notesAt = (x: Pick<Reason, "fragments">) => notesOn.get(keyOf(x)) ?? [];
  const commented = new Set(
    [...notesOn].filter(([, n]) => saidOf(n, rounds)?.turn === "agent").map(([k]) => k),
  );
  useEffect(() => {
    setNotesInCards(new Set([...notesOn.values()].flat().map((n) => n.id)));
  }, [notesOn]);
  // What is no card: the rows of the two blocks, by the change's index.
  const piles = useBlockRows(file, keyOf, view?.readiness);
  const { isRead, markRead } = piles;
  /** The changes as they stand on the screen, by index: the cards, «Nothing differs», what is to be read. */
  const shelves = [
    (file?.reasons ?? []).flatMap((_, i) => (piles.same.has(i) || piles.reads.has(i) ? [] : [i])),
    [...piles.same.keys()],
    [...piles.reads.keys()],
  ];
  /** Nothing left to do on it: accepted, read, or a comment on it waits for the agent — whole or part by part. */
  const settled = (i: number, taken: ReadonlySet<string>, said: ReadonlySet<string>): boolean => {
    const r = file?.reasons[i];
    if (!r) return true;
    const read = piles.reads.get(i);
    // Asked to show it, it is to be read all the same.
    if (read) return isRead(read) || taken.has(read.id) || (said.has(read.id) && !read.asked);
    return standOf({ key: keyOf(r), parts: (r.parts ?? []).map(keyOf) }, taken, said) !== "open";
  };
  /**
   * The next one still to decide after `i`, then from the top — a card while there is one, then a row of the blocks; none — all
   * are decided, nothing is open.
   */
  const openNext = (i: number, taken: ReadonlySet<string>, said: ReadonlySet<string>) => {
    const order = shelves.flatMap((shelf) => {
      const at = shelf.indexOf(i) + 1;
      return [...shelf.slice(at), ...shelf.slice(0, at)];
    });
    setFocus(order.find((k) => !settled(k, taken, said)) ?? null);
  };
  // What «Start over» takes back: a change accepted whole is one, of another — each part accepted by itself.
  const taking = (file?.reasons ?? []).reduce(
    (n, r) =>
      n +
      (accepted.has(keyOf(r)) ? 1 : (r.parts ?? []).filter((p) => accepted.has(keyOf(p))).length),
    0,
  );
  useEffect(() => setChangesAccepted(taking), [taking]);
  const allDecided = !!file && file.reasons.every((_, i) => settled(i, accepted, commented));
  // The branch's changes and what was said on them are both here: with none open, the first one to decide opens — as the round
  // begins, and when the agent's answer hands one back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the sets are read as they are then
  useEffect(() => {
    if (file && round !== null && focus === null && !allDecided) openNext(-1, accepted, commented);
  }, [file, readAt, round, hash, focus, allDecided]);
  const can = state.status === "ready" && canPlay(state.answering);
  const commands = useCommands(hash, !!file?.reasons.some(byPress), focus);
  /** What the card says of a change's commands; null — it runs none. */
  const commandsIn = (r: Reason): CommandsOf | null => {
    const all = commandsOn(r);
    if (!all.length) return null;
    return {
      when: [...new Set(all.map((c) => c.when))],
      asked: all.filter(
        (c, k) =>
          all.findIndex((x) => sameCommand(x, c)) === k &&
          !commands.allowed.some((x) => sameCommand(x, c)),
      ),
      databases: commands.databases,
    };
  };
  /**
   * The way of a reason, or of its part that is on a screen of its own, played in both versions: `quick` — as a change that
   * opened by itself; `slow` — each step pointed at first (compare/showing.ts). `putBack` — on the data the review began with,
   * whatever the person changed since: their own word (fresh-play.ts).
   */
  const show = (
    i: number,
    how: "quick" | "slow",
    j?: number,
    putBack = false,
    /** The person has just said yes to its commands. */
    allowed = false,
  ) => {
    const r = file?.reasons[i];
    const of = j === undefined ? r : r?.parts?.[j];
    if (!file || !r || !of?.scenario) return;
    // Its question is in the card: folded away, it is shown before anything is run.
    const asked = allowed ? [] : (commandsIn(r)?.asked ?? []);
    if (asked.length) {
      if (!state.panelOpen) return actions.setPanelOpen(true);
      if (allowing.current) return;
      allowing.current = true;
      void attempt(lineOf("change", keyOf(r)), () => commands.allow(asked)).then((ok) => {
        allowing.current = false;
        // Another change was opened meanwhile: this one runs when it is pressed there.
        if (ok && inFocus.current === r.name) shows.current(i, how, j, putBack, true);
      });
      return;
    }
    played.current = playsAs;
    if (j === undefined) before.current = verdictOf(i);
    const name = j === undefined ? runName(of, i) : runName(of, i, j);
    const { start, steps, look, log, screen, signedOut } = of.scenario;
    pressedFor.current.set(name, pressMark(of));
    partWay.current = j === undefined ? null : { name, look, key: keyOf(of) };
    const place = { ...(look ? { place: look } : {}), code: codeOf(file, i, j) };
    const play = () =>
      void actions.playAfresh(
        [
          {
            name,
            start,
            steps,
            beyond: true,
            show: true,
            ...(screen ? { screen } : {}),
            ...(signedOut ? { signedOut } : {}),
            ...(log === undefined ? {} : { log }),
            ...place,
          },
        ],
        how === "slow" ? "step" : "all",
        putBack,
      );
    // The page stays in the windows, dimmed, until the one the change starts from is drawn. In the middle of a walk there is no
    // page to keep: the way of this change takes its place at once.
    if (state.scenarios.active) play();
    else keepPage(Math.min(2, window.devicePixelRatio), play);
    leavePlace();
  };
  const allowing = useRef(false);
  /** `show` of the render that is on screen when the keeper has the person's yes. */
  const shows = useRef(show);
  shows.current = show;
  /** What is chosen on the site is of the place left behind; its lens would stand over what is shown next. */
  const leavePlace = () => {
    if (state.selection || state.lensSubject) actions.select(null);
  };
  // Another change opened, or none is left to: the site is lit by the open one or by nothing — whether or not a way leads to it.
  // It plays anew however it was opened, and the verdict it has is of a walk before. Before the effect that plays it.
  // The person signed in to the versions themselves: the open one is shown again, its page is no longer closed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once a change opened; the rest is read as it is then
  useEffect(() => {
    if (!file) return;
    played.current = null;
    placed.current = null;
    before.current = focus === null ? undefined : verdictOf(focus);
    leavePlace();
    const plays = !!focused?.scenario && !byPress(focused);
    if (!plays) dropPage();
    // The walk to the one before goes on no longer, nor is one still being prepared begun; a way of its own takes the place of a
    // walk by itself.
    if (state.preparing || (!plays && (state.scenarios.active || state.showing))) actions.stopRun();
    // What only a guest sees is behind; a change with a way is signed in for as it is played.
    if (!plays && state.view?.login?.guest) void actions.signInAgain();
  }, [focus, state.handSigned]);
  // The reason in focus plays by itself once the versions answer: open it, and both are already there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `show` is this render's; the trigger is the focus
  useEffect(() => {
    if (
      focus === null ||
      !can ||
      !playsAs ||
      readAt !== (sha ?? null) ||
      played.current === playsAs ||
      byPress(file?.reasons[focus])
    )
      return;
    show(focus, "quick");
  }, [focus, can, playsAs, readAt, state.handSigned]);

  // The walk is done: the reason opens with the lens. A place base has too — its item selected, the automatic lens opens on it
  // with both versions side by side; a page only the branch has — the session shows it alone, the «NEW» panel where the lens stands.
  const focused = focus !== null ? file?.reasons[focus] : undefined;
  inFocus.current = focused?.name ?? null;
  const focusKey = focused ? keyOf(focused) : null;
  const adds = useLensAdds(useIsWide());
  /** Where the open change and its parts are on the pages, once its way is walked. */
  const here = state.parts?.of === focusKey ? state.parts : null;
  /** The open one is a row of a block, not a card. */
  const inBlock = focus !== null && (piles.same.has(focus) || piles.reads.has(focus));
  /** What each way was that the person pressed for (`pressMark`), by the name it is played under. */
  const pressedFor = useRef(new Map<string, string>());
  const pressMark = (of: Pick<Reason, "scenario">) => `${playsAs}|${JSON.stringify(of.scenario)}`;
  /** Of the change, or of its part with a way of its own. */
  const verdictOf = (i: number, j?: number) => {
    const r = file?.reasons[i];
    const of = j === undefined ? r : r?.parts?.[j];
    const name = of && (j === undefined ? runName(of, i) : runName(of, i, j));
    // About to be played again: what the walk before came to is over.
    if (!name || state.preparing?.names.includes(name)) return undefined;
    // What plays by itself is played again on a new commit or a mended scenario; what waits for a press is, till then, not shown.
    if (byPress(r) && pressedFor.current.get(name) !== pressMark(of)) return undefined;
    return state.scenarios.verdicts[name];
  };
  /**
   * What was shown on this commit, since the review began or was started over: `whole` — a change at the end of its way, `part` — a
   * part there, or at the end of its own. By the code, so it stays whatever the person opens in between.
   */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const seenAs = (what: "whole" | "part", key: string) => `${playsAs}|${what}|${key}`;
  const markSeen = (what: "whole" | "part", ...keys: string[]) =>
    setSeen((was) => {
      const more = keys.map((k) => seenAs(what, k)).filter((k) => !was.has(k));
      return more.length ? new Set([...was, ...more]) : was;
    });
  const verdictNow = focus !== null ? verdictOf(focus) : undefined;
  /** The open change's own place: by the words of its telling, or — they are not on the page — by its code. */
  const placeNow: Place | undefined = verdictNow?.byCode ?? focused?.scenario?.look;
  const placed = useRef<string | null>(null);
  /** What to look at for the change: its own place — as its way has found it —, else the first part's still to be decided. */
  const lookOf = (r: Reason): Place | undefined => {
    const named = (r.parts ?? []).flatMap((p, j) => (p.look ? [{ p, at: partPlaces[j] }] : []));
    return placeNow ?? (named.find(({ p }) => !accepted.has(keyOf(p))) ?? named[0])?.at;
  };
  // The walk ended, and where it ended is what the screen shows; whether base has that page, the session says.
  const [ended, setEnded] = useState<{ of: number; ok: boolean } | null>(null);
  // Of the change open now: the one before had walked to a page this one is not on.
  const endedHere = ended?.of === focus ? ended : null;
  const arrived = !!endedHere?.ok;
  /** The part whose way of its own is being walked. */
  const partWay = useRef<{ name: string; look: Place | undefined; key: string } | null>(null);
  /** The verdict whose place the window went out round already. */
  const lit = useRef<object | null>(null);
  // The way is walked and the place seen: the window goes out round it at once, while the versions are still watched for one of
  // them leaving the page — taken back then with the verdict (session.ts, `syncShow`). The person writing, or deciding in a
  // dialog, is not taken from it. It is in the server's answers or in a log: nothing on the pages is looked at.
  const goOutRound = (verdict: NonNullable<typeof verdictNow>, look: Place | undefined) => {
    if (lit.current === verdict) return;
    lit.current = verdict;
    if (look && !offPage(verdict) && !boxShown && !modalLayerOpen()) actions.showPlace(look);
  };
  /** The change is still to be chosen in the list, once the window is back. */
  const [toChoose, setToChoose] = useState(false);
  const reachedNew = arrived && state.lone === "branch";
  const met = state.diff.state !== "loading" && !state.held;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the trigger is the verdict told
  useEffect(() => {
    const { active, arrived, current, verdicts } = state.scenarios;
    // Walked anew, or its verdict taken back: the next one is shown for itself.
    if (active && !arrived) lit.current = null;
    const verdict = arrived && current ? verdicts[current.name] : undefined;
    if (!verdict?.ok || !met || !focused) return;
    const part = partWay.current;
    if (part?.name === current?.name) goOutRound(verdict, verdict.byCode ?? part?.look);
    else if (verdict === verdictNow) goOutRound(verdict, lookOf(focused));
  }, [state.scenarios, met]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the trigger is the verdict; entries are read as they are then
  useEffect(() => {
    if (!focused || !verdictNow || state.scenarios.active) return;
    // Back on a reason shown before: a choice made by its old verdict would stop the walk that has just started.
    if (verdictNow === before.current) return;
    // The versions have not met where the walk ended: whose page it is, and what is on it, is not known yet.
    if (verdictNow.ok && !met) return;
    const mark = `${hash}:${focus}:${verdictNow.ms}`;
    if (placed.current === mark) return;
    placed.current = mark;
    if (focus !== null) setEnded({ of: focus, ok: verdictNow.ok });
    if (!verdictNow.ok) return;
    markSeen("whole", keyOf(focused));
    goOutRound(verdictNow, lookOf(focused));
    if (offPage(verdictNow)) return;
    setToChoose(!state.lone && !focused.parts?.length);
  }, [verdictNow, state.scenarios.active, met, focused, hash]);
  // A part on a screen of its own, shown by its row: the same, and nothing is chosen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the part's way is walked
  useEffect(() => {
    const way = partWay.current;
    const verdict = way && state.scenarios.verdicts[way.name];
    if (!way || !verdict || state.scenarios.active || (verdict.ok && !met)) return;
    partWay.current = null;
    if (!verdict.ok) return;
    markSeen("part", way.key);
    goOutRound(verdict, verdict.byCode ?? way.look);
  }, [state.scenarios, met]);
  // …and as it comes back — the lens opens while the last of the dimness goes — the change is chosen: a reason with parts has its
  // parts for a lens; one thing — the list's item where it is, the automatic lens on it.
  const shown = state.showing !== null && state.showing.phase !== "out";
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the window is back; the entries are read as they are then
  useEffect(() => {
    if (!toChoose || shown || !here) return;
    setToChoose(false);
    // Chosen meanwhile by the person — theirs stays; its code is read — no lens takes its place.
    if (state.selection || codeOpen) return;
    // Of what is on screen: the same name may stand in another state of the page too, and the choice is of what was shown.
    const uid = here.seat?.uid;
    if (!uid) return;
    // No item is that very place: its own lens, as the automatic one opens on an item.
    if (partOf(uid) === null) actions.selectShown(uid);
    else if (isAutoLens() && adds(here.seat?.boxes)) openLens(actions, uid);
  }, [toChoose, shown, here]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another reason in focus — its place is still to be found
  useEffect(() => {
    setEnded(null);
    actions.dropTexts();
    partWay.current = null;
    setToChoose(false);
    writeOn(toWrite.current ? "whole" : null);
    toWrite.current = false;
    setShownPart(null);
  }, [focus]);
  /** The comment of the row that is just coming in hand was pressed (`toggleComment`). */
  const toWrite = useRef(false);
  /** What was chosen is the comment's: with no box, or on another part, nothing is; `on` — chosen with this very press. */
  const writeOn = (what: "whole" | number | null, on: About | null = null) => {
    // With the panel folded a comment unfolds it, as an item's does (`askComposer`).
    if (what !== null && !state.panelOpen) actions.setPanelOpen(true);
    // The person is deciding: the screen points at a button no more.
    if (what !== null && state.decisionPoint) actions.pointDecision(null);
    if (on || what !== box) setAbout(on);
    setBox(what);
  };
  // A new commit with the box open on the same change: its lines may stand elsewhere now, the decision may be told no more. Not
  // found — the comment is of the whole.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once a telling
  useEffect(() => {
    if (!about || !file) return;
    const of = typeof box === "number" ? focused?.parts?.[box] : focused;
    const decision = decisionIn(about);
    if (decision !== null) return setAbout(of && decisionOf(of, decision) ? about : null);
    const at = of && picked && linesNow(picked, piecesOf(of, file));
    const lines = at && ownLines({ ...picked, ...at }, of, file);
    setAbout(lines ? { lines } : null);
  }, [file]);

  // What is inside the change is looked for once the way to it is walked, and nothing plays. As large as the screen — its card
  // lists it, with the numbers on the site: judged once, as it opens, the rows under the site not there yet to take of its size.
  const walking = state.scenarios.active;
  const [listed, setListed] = useState<{ of: string; is: boolean } | null>(null);
  /** The open change's number. */
  const n = (focus ?? -1) + 1;
  /** What the review refused of the open change: an accept or its taking back, by any entry, else a comment. */
  const error = useRefusal(...(focusKey ? [lineOf("change", focusKey)] : [])) ?? notSaid;
  const inCard = listed !== null && listed.of === focusKey && listed.is && !reachedNew;
  // The card keeps its list while a way is walked again.
  const lastHere = useRef(here);
  if (here) lastHere.current = here;
  const lines = here ?? (lastHere.current?.of === focusKey ? lastHere.current : null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once a change, as its place is first measured
  useEffect(() => {
    if (!here || !focusKey || listed?.of === focusKey) return;
    // Nobody named the change's place: its largest part stands for it.
    const seen = (b: ElementBoxes) => !!b.base || !!b.branch;
    const area = (b: ElementBoxes) =>
      Math.max(...[b.base, b.branch].map((x) => (x ? x.w * x.h : 0)));
    const place = seen(here.whole)
      ? here.whole
      : here.parts.map((p) => p.boxes).sort((a, b) => area(b) - area(a))[0];
    setListed({ of: focusKey, is: !!place && seen(place) && !adds(place) && !!here.parts.length });
  }, [here, focusKey]);
  /** The rows under the site stand until it is known where the parts go: not while the way is walked. */
  const undecided = listed?.of !== focusKey && (walking || arrived);
  // The parts on the change's screen: the page may go on from there, they have been seen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `markSeen` and `keyOf` are of this file
  useEffect(() => {
    const met = here?.parts.flatMap((p, j) => {
      const part = p.kind && focused?.parts?.[j];
      return part ? keyOf(part) : [];
    });
    if (met?.length) markSeen("part", ...met);
  }, [here, focused, playsAs]);
  /**
   * The changes whose place the person was shown, by the name their verdicts go by: a verdict goes as the way is walked again, and
   * that it was shown stays — on the next commit too, while its number and name are the same.
   */
  const [shownOnce, setShownOnce] = useState<ReadonlySet<string>>(new Set());
  const nameNow = focused && focus !== null ? runName(focused, focus) : null;
  const reachedNow = !!verdictNow?.ok;
  useEffect(() => {
    if (reachedNow && nameNow)
      setShownOnce((was) => (was.has(nameNow) ? was : new Set([...was, nameNow])));
  }, [reachedNow, nameNow]);
  const wasShown = reachedNow || (nameNow !== null && shownOnce.has(nameNow));
  // Its way was to be played and was let go before it began — the person went elsewhere on the site: nothing is coming any more.
  const prepares = nameNow !== null && !!state.preparing?.names.includes(nameNow);
  const [letGo, setLetGo] = useState<string | null>(null);
  const prepared = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: as the preparing begins and ends; the rest is read as it is then
  useEffect(() => {
    const was = prepared.current;
    prepared.current = prepares ? nameNow : null;
    if (prepares) setLetGo(null);
    else if (was === nameNow && !state.scenarios.active && !verdictNow) setLetGo(was);
  }, [prepares, nameNow]);
  /** Its own way is walked now. */
  const walksNow = state.scenarios.active && state.scenarios.current?.name === nameNow;
  const wholeShown: Shown = focused
    ? shownOf({
        way: !!focused.scenario,
        seen: seen.has(seenAs("whole", keyOf(focused))),
        verdict: verdictNow,
        coming: byPress(focused) ? prepares || walksNow : nameNow !== letGo,
      })
    : "no";
  /** The change's screen came, and the part was on it neither by its words nor by its code: nobody has seen it. */
  const away = (focused?.parts ?? []).map(
    (p, j) =>
      !p.scenario &&
      lines?.parts[j]?.kind === null &&
      !seen.has(seenAs("part", keyOf(p))) &&
      !(j === 0 && focus !== null && lent.has(focus)),
  );
  const walkedNow = walking ? state.scenarios.current?.name : undefined;
  const partsShown = (focused?.parts ?? []).map((p, j): Shown => {
    const met = seen.has(seenAs("part", keyOf(p)));
    if (focus === null) return "no";
    if (!p.scenario)
      return j === 0 && lent.has(focus)
        ? wholeShown
        : partShownOf(wholeShown, { met, away: !!away[j] });
    const name = runName(p, focus, j);
    const coming = walkedNow === name || !!state.preparing?.names.includes(name);
    return shownOf({ way: true, seen: met, verdict: verdictOf(focus, j), coming });
  });
  /** The numbers of the changes shown whole, open now or before. */
  const shownWhole = (file?.reasons ?? []).flatMap((r, i) => {
    const was = (what: "whole" | "part", x: Pick<Reason, "fragments">): Shown =>
      seen.has(seenAs(what, keyOf(x))) ? "yes" : "no";
    const whole = was("whole", r);
    const parts = (r.parts ?? []).map((p, j) =>
      accepted.has(keyOf(p)) ? null : j === 0 && lent.has(i) ? whole : was("part", p),
    );
    return allShown(whole, parts) ? [i + 1] : [];
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: made anew each render, told by its numbers
  useEffect(() => setShownChanges(new Set(shownWhole)), [shownWhole.join()]);
  /** The agent was asked to show it, and has not answered yet. */
  const askedToShow = (x: Pick<Reason, "fragments">) =>
    commented.has(keyOf(x)) && notesAt(x).some((note) => note.fix && !isAnswered(note));
  /** The open change, or its part `j`, as its main button reads it (shown-of.ts). */
  const targetOf = (r: Reason, i: number, j?: number): Target => {
    const of = j === undefined ? r : (r.parts?.[j] ?? r);
    const verdict = j === undefined || of.scenario ? verdictOf(i, j) : undefined;
    return {
      shown: j === undefined ? wholeShown : (partsShown[j] ?? "no"),
      way: !!of.scenario,
      stopped: !!verdict && !verdict.ok && !verdict.cancelled,
      data:
        !!seededPoint(state.pair) &&
        !!state.oldData[j === undefined ? runName(of, i) : runName(of, i, j)],
      ask: canDecide(state) && !!state.agent?.on && !askedToShow(of),
    };
  };
  const main: Main =
    focused && focus !== null
      ? mainOf(
          targetOf(focused, focus),
          (focused.parts ?? []).map((p, j) =>
            accepted.has(keyOf(p)) ? null : targetOf(focused, focus, j),
          ),
        )
      : { is: "none" };
  /** What the buttons of part `j` do: until its change was shown, a part of that screen is where the change is. */
  const partMain = (j: number): Main => {
    if (!focused || focus === null) return { is: "none" };
    const part = focused.parts?.[j];
    if (part && accepted.has(keyOf(part))) return main.is === "show" ? main : { is: "none" };
    const of = targetOf(focused, focus, j);
    return part?.scenario || of.shown === "yes" || wholeShown === "yes"
      ? mainOfPart(of, j)
      : mainOf(targetOf(focused, focus), []);
  };
  const partLines: PartLine[] | null =
    inCard && lines
      ? lines.parts.map((p, j) => ({
          name: p.name,
          kind: p.kind,
          accepted: !!focused?.parts?.[j] && accepted.has(keyOf(focused.parts[j])),
          shown: partsShown[j] ?? "no",
          zooms: p.kind !== null && adds(p.boxes),
          elsewhere: !!focused?.parts?.[j]?.scenario,
          decisions: focused?.parts?.[j]?.decisions,
        }))
      : null;
  /** A part pressed — its row, or its number on the site: it is shown; pressed again, the page is the whole change's. */
  const choosePart = (j: number) => {
    const line = partLines?.[j];
    if (!line?.kind) return;
    if (typeof box === "number") writeOn(null);
    setShownPart(null);
    if (here?.chosen === j) actions.choosePart(null);
    else actions.choosePart(j, line.zooms);
  };

  // Its code under the site, once the person asked for it: the strip stays from change to change, and the place in sight above it
  // is the change's, or the part's the person is on — once the pages are there.
  const files = useMemo(() => (focused && file ? filesOf(focused, file) : []), [focused, file]);
  const onPart = here?.chosen ?? shownPart;
  /** Where each part is looked at: on this screen — by its words or by its code —, else where its own way ends. */
  const { verdicts } = state.scenarios;
  const ownPlaces = useMemo(
    () =>
      (focused?.parts ?? []).map((p, j): Place | undefined => {
        const own = p.scenario && focus !== null && verdicts[runName(p, focus, j)]?.byCode;
        return own || p.scenario?.look;
      }),
    [focused, focus, verdicts],
  );
  const partPlaces = useMemo(
    () =>
      (focused?.parts ?? []).map(
        (p, j): Place | undefined => here?.parts[j]?.byCode ?? p.look ?? ownPlaces[j],
      ),
    [focused, here, ownPlaces],
  );
  const codePlace =
    focused && arrived && !walking
      ? ((onPart === null ? undefined : partPlaces[onPart]) ?? lookOf(focused) ?? null)
      : null;
  useEffect(() => {
    if (!file || focus === null || !focused || !focusKey || !arrived || walking)
      return actions.placeParts(null);
    actions.placeParts({
      of: focusKey,
      name: focused.name,
      whole: placeNow ?? null,
      listed: inCard,
      parts: (focused.parts ?? []).map((p, j) => ({
        name: p.name,
        look: p.scenario ? null : (p.look ?? null),
        accepted: accepted.has(keyOf(p)),
        ...(p.scenario ? { own: ownPlaces[j] } : { code: codeOf(file, focus, j) }),
      })),
    });
  }, [
    file,
    focus,
    focused,
    focusKey,
    placeNow,
    ownPlaces,
    arrived,
    walking,
    inCard,
    accepted,
    keyOf,
    actions,
  ]);
  useEffect(() => () => actions.placeParts(null), [actions]);
  // The numbers on the site are the changes', as on their cards: never those of Twinfork's own list. The open one stands out there,
  // and its card is at it — with or without a way to it.
  useEffect(() => {
    if (!file) return actions.tellChanges(null);
    actions.tellChanges({
      list: file.reasons.map((r, i) => ({
        n: i + 1,
        name: r.name,
        accepted: accepted.has(keyOf(r)),
        pieces: piecesNamed(r.fragments, file),
      })),
      open: focusKey ? { n, look: codePlace } : null,
      ...(file.same ? { same: file.same } : {}),
    });
  }, [file, accepted, keyOf, focusKey, n, codePlace, actions]);
  useEffect(() => () => actions.tellChanges(null), [actions]);
  const code = focusKey && { id: focusKey, files, place: codePlace };
  const toggleCode = () => actions.openCode(codeOpen || !code ? null : code);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `code` is made anew each render, of these
  useEffect(() => {
    if (!codeOpen) return;
    if (code) actions.openCode(code);
    // Nothing is left to decide and no change is open: there is no code to show.
    else if (allDecided) actions.openCode(null);
  }, [codeOpen, focusKey, files, codePlace, allDecided, actions]);
  // Lines pressed there: the comment is about them. A part's box that is open keeps it, when they are that part's.
  const pick = (at: LinesAt) => {
    const own = focused && file && ownLines(at, focused, file);
    if (!own) return;
    const part = typeof box === "number" ? focused.parts?.[box] : undefined;
    writeOn(part && ownLines(at, part, file) ? box : "whole", { lines: own });
  };
  const picks = useRef(pick);
  picks.current = pick;
  const onPick = useCallback((at: LinesAt) => picks.current(at), []);
  useEffect(() => {
    setCodePick(focusKey ? { lines: picked, pick: onPick } : null);
  }, [focusKey, picked, onPick]);

  // The lens of the open change: its place on screen; of one with parts — the first part's not decided that has a place.
  const placeSeat = useMemo(() => {
    if (!focused || !arrived || !here) return null;
    const at = (seat: SeatBox | null | undefined) => {
      if (!seat) return null;
      const own = partOf(seat.uid) !== null;
      const lens = own
        ? adds(seat.boxes)
        : state.entries.some((e) => e.uid === seat.uid && hasLens(e));
      return lens ? seat : null;
    };
    const parts = (focused.parts ?? []).map((p, j) => ({
      seat: here.parts[j]?.seat,
      taken: accepted.has(keyOf(p)),
    }));
    for (const p of [...parts.filter((x) => !x.taken), ...parts.filter((x) => x.taken)]) {
      const seat = at(p.seat);
      if (seat) return seat;
    }
    return at(here.seat);
  }, [focused, here, adds, arrived, state.entries, accepted, keyOf]);
  const place = offPage(verdictNow) ? null : (placeSeat?.uid ?? null);
  const lensOpen = state.lensSubject !== null;
  // The part whose place the lens stands on; -1 — none (or the change is one thing).
  const lensUid = state.lensSubject?.kind === "item" ? state.lensSubject.uid : null;
  const lensPart = useMemo(() => {
    if (!lensUid || !focused?.parts?.length) return -1;
    const own = partOf(lensUid);
    if (own !== null) return own;
    return here?.parts.findIndex((p) => p.seat?.uid === lensUid) ?? -1;
  }, [lensUid, focused, here]);
  /** What the lens's own buttons and box are about. */
  const lensOn = lensPart >= 0 ? lensPart : "whole";
  const inLens = lensOpen && box === lensOn;
  // Begun in the lens on a part the card has no row for: with the lens away the box waits for it, its words kept.
  const boxShown = inLens || (state.panelOpen && (box === "whole" || (box !== null && inCard)));
  // Another change is open: what was refused was about the last one.
  useEffect(() => {
    if (file && (!focusKey || !isAbout(refusalNow(), lineOf("change", focusKey)))) clearRefusal();
  }, [file, focusKey]);
  // The next one opened before the answer: a refused one is open again, with its words. The person writing is not taken from it.
  const refusal = useRefusalNow();
  // biome-ignore lint/correctness/useExhaustiveDependencies: once a refusal, or once the box is closed
  useEffect(() => {
    const at = file?.reasons.findIndex((r) => isAbout(refusal, lineOf("change", keyOf(r)))) ?? -1;
    if (at >= 0 && !boxShown) setFocus(at);
  }, [refusal, boxShown]);
  // The page shows the place as large as the lens would: no button, and Z opens nothing. A lens that is open can be closed.
  const lensAdds =
    !!place &&
    adds(partOf(place) === null ? state.boxes[place] : placeSeat?.boxes, !!state.inState[place]);
  const chosenPart = here?.chosen ?? null;
  /** The part the buttons over the site are of: the lens's, else — with no card in the panel — the one shown on the site; -1 — none. */
  const sitePart =
    lensPart >= 0 ||
    lensOpen ||
    state.panelOpen ||
    chosenPart === null ||
    !focused?.parts?.[chosenPart]
      ? lensPart
      : chosenPart;
  const siteOn = sitePart >= 0 ? sitePart : "whole";
  const zoomsIn = chosenPart !== null && !!partLines?.[chosenPart]?.zooms;
  useEffect(() => {
    // Of a change its card lists only the small part the person is on has a lens.
    const open = inCard
      ? () => zoomsIn && openLens(actions, partUid(chosenPart ?? 0))
      : () => lensAdds && openLens(actions, place);
    setReasonLens(inCard || place ? open : null);
    return () => setReasonLens(null);
  }, [place, lensAdds, inCard, zoomsIn, chosenPart, actions]);

  /** The way to the change is walked, or is to be, or its place is being shown: where it ends is not known yet. */
  const onTheWay =
    walking ||
    shown ||
    toChoose ||
    (!endedHere && !!focused?.scenario && !byPress(focused) && can && focus !== null);
  // Where its card stands with the panel folded, once the way to it is over: at its place on the page, as the session has found it.
  const card =
    onTheWay || state.stand === null ? null : state.stand === "here" ? "place" : "corner";
  // With the panel folded a refusal is said by that card, or under the lens. With the highlights off, or base alone on the screen,
  // there is no card: the panel unfolds on the change, once a refusal.
  const refused = !!focusKey && isAbout(refusal, lineOf("change", focusKey));
  const carded = state.highlight && (state.mode === "split" || state.top === "branch");
  // biome-ignore lint/correctness/useExhaustiveDependencies: once a refusal, or once the way is over; the rest is read as it is then
  useEffect(() => {
    if (refused && !onTheWay && !state.panelOpen && !lensOpen && !carded)
      actions.setPanelOpen(true);
  }, [refused, refusal, onTheWay, lensOpen]);

  // The open change stays whole in sight: as it opens, as it grows, and as the panel unfolds.
  const cardAt = useRef<HTMLDivElement>(null);
  const blocksAt = useRef<HTMLDivElement>(null);
  const inSight = () =>
    (cardAt.current ?? blocksAt.current?.querySelector("[data-current]"))?.scrollIntoView({
      block: "nearest",
    });
  const walked = verdictNow && !verdictNow.ok ? "stopped" : !!verdictNow;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what makes the card another size
  useLayoutEffect(() => {
    inSight();
  }, [focus, box, about, walked, place === null, inCard, file, state.panelOpen]);

  // The lens of the reason in focus: the branch alone when new; its parts' rows, marked as they are decided.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `away` and `partsShown` are made anew each render, of these
  useEffect(() => {
    if (!focused || inBlock || inCard || undecided || codeOpen) return setNewPlace(null);
    const parts = focused.parts?.length
      ? focused.parts.map((p, j) => ({
          name: p.name,
          here: !p.scenario,
          lost: walked === "stopped" || !!away[j],
          accepted: accepted.has(keyOf(p)),
          shown: partsShown[j] ?? "no",
          decisions: p.decisions,
        }))
      : null;
    if (!parts && !reachedNew) return setNewPlace(null);
    setNewPlace({
      name: focused.name,
      what: focused.what,
      look: placeNow?.text ?? null,
      isNew: reachedNew,
      parts,
    });
  }, [
    focused,
    placeNow,
    reachedNew,
    accepted,
    keyOf,
    inCard,
    inBlock,
    undecided,
    codeOpen,
    walked,
    away.join(),
    partsShown.join(),
  ]);
  // This render's own: what a row does is done with what is known now.
  useEffect(() =>
    setPartHands(
      focus === null
        ? null
        : {
            accept: (j) => acceptPart(focus, j),
            show: (j) => showPart(focus, j),
            comment: (j, said, on) => comment(focus, said, on, j),
            choose: choosePart,
          },
    ),
  );
  // The buttons over the site: the open change's, or those of the part they stand at.
  useEffect(() => {
    // What cannot be shown, or is the same in both versions, has no place there: it is decided in its block.
    if (focus === null || !focused || inBlock) {
      setSiteDecision(null);
      return setSiteHands(null);
    }
    const p = focused.parts?.[sitePart];
    const j = p ? sitePart : undefined;
    const siteMain = j === undefined ? main : partMain(j);
    setSiteDecision({
      id: keyOf(p ?? focused),
      n,
      name: focused.name,
      card,
      atPlace: !!p || lensUid === place,
      parts: focused.parts?.length ?? 0,
      part: p ? { at: sitePart, name: p.name, listed: inCard } : null,
      accepted: accepted.has(keyOf(p ?? focused)),
      here: arrived && (!focused.parts?.length || !!p),
      writing: inLens,
      about,
      error,
      main: siteMain,
      way: wayOf(focused),
    });
    setSiteHands({
      main: () => press(siteMain, focus, j),
      undo: () => undo(focus),
      write: (open) => writeOn(open ? siteOn : null),
      whole: () => setAbout(null),
      comment: (said) => comment(focus, said, about, j),
      draft: draftOn(keyOf(p ?? focused)),
      show: () => showWay(focus),
      code: toggleCode,
    });
  });
  useEffect(
    () => () => {
      setSiteDecision(null);
      setSiteHands(null);
      setNewPlace(null);
      setPartHands(null);
      setNotesInCards(new Set());
      setChangesAccepted(0);
      setCodePick(null);
      setChangeKeys(null);
      setChangeOpener(null);
      setLeftOpens(false);
      setShownChanges(new Set());
    },
    [],
  );

  /**
   * The keys of a reason accepted, or taken back: shown at once, said to the keeper; one that did not get there is as it was,
   * and the reason's card says why.
   */
  const decide = (
    r: Reason,
    keys: readonly string[],
    on: boolean,
    say = () => actions.acceptChanges(keys, on),
  ) => {
    const press = ++presses.current;
    const at = new Date().toISOString();
    setPressed((was) => new Map([...was, ...keys.map((k) => [k, { on, press, at }] as const)]));
    const write = async () => {
      try {
        await say();
      } catch (e) {
        // Pressed again meanwhile: that press has its own answer to come.
        if (keys.some((k) => waiting.current.get(k)?.press === press)) throw e;
      }
    };
    void attempt(lineOf("change", keyOf(r)), write).then(() =>
      setPressed((was) => new Map([...was].filter(([, x]) => x.press !== press))),
    );
  };
  /** The keys taken; nothing left to decide on the reason — the next one opens. */
  const take = (i: number, keys: string[]) => {
    const r = file?.reasons[i];
    if (!r || !keys.length) return;
    const next = new Set([...accepted, ...keys]);
    decide(r, keys, true);
    if (settled(i, next, commented)) openNext(i, next, commented);
  };
  // The open reason whole, once all of it was shown: with parts — «Accept all», the reason's key and each part's.
  const accept = (i: number) => {
    const r = file?.reasons[i];
    if (r && file && i === focus && main.is === "accept") take(i, allKeys(r, file.fragments));
  };
  const undo = (i: number) => {
    const r = file?.reasons[i];
    if (r && file) decide(r, allKeys(r, file.fragments), false);
  };
  /**
   * The newest accept, or mark «read», taken back, and its change opened: the accept just pressed counts before the review has it.
   */
  const undoNewest = () => {
    const now = [...pressed].map(([key, { on, at }]) => ({
      key,
      type: on ? ("accept" as const) : ("unaccept" as const),
      at,
    }));
    const kept = mergedChanges({ changes: now }, state.review?.review ?? {});
    const newest = newestAccept(kept, changes);
    const taken = kept.changes?.find((w) => w.key === newest?.keys[0])?.at ?? "";
    const marks = (state.review?.review.reads ?? []).filter((m) => m.on && m.at > taken);
    const read = [...piles.reads]
      .filter(([, row]) => isRead(row))
      .map(([i, row]) => ({ i, at: marks.find((m) => m.key === row.id)?.at ?? "" }))
      .reduce((a, b) => (b.at > a.at ? b : a), { i: -1, at: "" });
    if (read.at) {
      markRead(read.i, false);
      return setFocus(read.i);
    }
    if (!newest) return;
    // Taken with the others of «Nothing differs», it goes back with them.
    if (piles.same.has(newest.change.n - 1)) return acceptBlock(false);
    decide(newest.change.reason, newest.keys, false);
    setFocus(newest.change.n - 1);
  };
  const acceptPart = (i: number, j: number) => {
    const r = file?.reasons[i];
    const part = r?.parts?.[j];
    if (r && part && file && partsShown[j] === "yes" && !accepted.has(keyOf(part)))
      take(i, partKeys(r, j, accepted, file.fragments));
  };
  // A comment on a reason or a part of one: tied to it by its key; what the agent is told of it, and the accept it takes back, are
  // the keeper's (review/say.ts). Nothing left to decide — the next one opens.
  const comment = async (
    i: number,
    { text, ready }: SaidText,
    about: About | null,
    j?: number,
    fix?: true,
  ): Promise<boolean> => {
    const r = file?.reasons[i];
    if (!r || !file || !text.trim()) return false;
    const part = j === undefined ? undefined : r.parts?.[j];
    const on = changes.find((c) => c.reason === r && c.part === part);
    if (!on) return false;
    const lines = linesIn(about);
    const decision = decisionIn(about);
    const sent = await say(BRANCH_UID, {
      type: "remark",
      text,
      reason: on.key,
      change: { name: r.name, ...(part ? { part: part.name } : {}) },
      ...(lines ? { lines } : {}),
      ...(decision !== null ? { decision } : {}),
      ...(ready === "take" ? { take: true } : {}),
      ...(ready === "why" ? { question: true } : {}),
      ...(fix ? { fix } : {}),
    });
    if (!sent) return false;
    const back = reopenedBy(on, changes);
    const left = new Set([...accepted].filter((k) => !back.includes(k)));
    const said = new Set([...commented, on.key]);
    if (settled(i, left, said)) openNext(i, left, said);
    return true;
  };
  /** What the button that shows the change is called: of one that runs a command, whether the press is a yes to it. */
  const wayOf = (r: Reason): string | null => {
    const its = commandsIn(r);
    if (its?.asked.length) return COMMAND_WORDS.run;
    return its && !wasShown ? COMMAND_WORDS.show : wayWords(r, wasShown);
  };
  /** «Show the way»: the whole change's, whatever part was shown last. */
  const showWay = (i: number) => {
    setShownPart(null);
    show(i, "slow");
  };
  /** A part on a screen of its own is shown there, and decided on its row. */
  const showPart = (i: number, j: number) => {
    if (typeof box === "number") writeOn(null);
    setShownPart(j);
    show(i, "quick", j);
  };
  const ask = (i: number, j?: number) => {
    const v = verdictOf(i, j);
    const why = v && !v.ok && (v.detail ?? `it stopped at step ${v.stoppedAt}`);
    const text = why ? LADDER_WORDS.askShowFixNote(why) : LADDER_WORDS.askShowNote;
    return comment(i, { text, ready: null }, null, j, true);
  };
  const putBack = (i: number, j?: number) => show(i, "quick", j, true);
  /** What a main button does, of the open change or of its part `at` (shown-of.ts `Main`). */
  const press = (what: Main, i: number, at?: number) => {
    if (what.is === "accept") at === undefined ? accept(i) : acceptPart(i, at);
    else if (what.is === "show") what.part === undefined ? showWay(i) : showPart(i, what.part);
    else if (what.is === "ask") void ask(i, what.part);
    else if (what.is === "put-back") putBack(i, what.part);
  };

  /**
   * The change after the open one, or before it, the decided too; at the ends it stays. None open — the first, or the last. While a
   * way is recorded it stays as well: a change that opens plays, and the recording is the person's.
   */
  const step = (by: 1 | -1) => {
    const order = shelves.flat();
    if (state.recording || !order.length) return;
    const last = order.length - 1;
    setFocus((at) => {
      const to = at === null ? (by > 0 ? 0 : last) : order.indexOf(at) + by;
      return order[Math.min(Math.max(to, 0), last)] ?? null;
    });
  };

  // A, U, C, D, R, J and K are the open change's (keys.ts asks, by reason-mode.ts). R stays the recording's while one goes on, and where
  // there is no way to play. A is the main button — but for the data put back, which takes what the person entered with it. U is the
  // card's «Undo accept»; on a change not accepted, or with none open, — the newest accept.
  const onKey = (key: ChangeKey): boolean => {
    const read = focus === null ? undefined : piles.reads.get(focus);
    if (key === "undo-accept") {
      if (focus !== null && read && isRead(read)) markRead(focus, false);
      else if (focus !== null && piles.same.has(focus) && accepted.has(focusKey ?? ""))
        acceptBlock(false);
      else if (focus !== null && focused && accepted.has(keyOf(focused))) undo(focus);
      else undoNewest();
      return true;
    }
    if (key === "next" || key === "prev") {
      step(key === "next" ? 1 : -1);
      return true;
    }
    if (focus === null) return false;
    // With the lens, or the card at the place, on a part A is that part's, as the button beside it: never more than what it names.
    if (key === "accept" && inBlock) {
      // What says why a row stands there is in the panel: folded, it is unfolded first.
      if (!state.panelOpen) actions.setPanelOpen(true);
      else if (read) readOn();
      else if (accepted.has(focusKey ?? "")) openNext(focus, accepted, commented);
      else acceptBlock(true);
    } else if (key === "accept" && sitePart < 0 && accepted.has(focusKey ?? ""))
      openNext(focus, accepted, commented);
    else if (key === "accept") {
      const now = sitePart >= 0 ? partMain(sitePart) : main;
      // Nor does the key that takes one change after another run a command, allowed or not: its button does, or R.
      const runs = now.is === "show" && byPress(focused ?? undefined);
      if (now.is !== "put-back" && !runs) press(now, focus, sitePart >= 0 ? sitePart : undefined);
    } else if (key === "remark") writeOn(siteOn);
    else if (key === "code") toggleCode();
    else if (focused?.scenario && !state.recording) show(focus, "slow");
    else return false;
    return true;
  };
  // With the buttons they stand for: a key pressed as «Accept» has just come does what it says.
  useLayoutEffect(() => setChangeKeys(file ? onKey : null));
  useEffect(() => setChangeOpener(file ? (n) => setFocus(n - 1) : null), [file]);
  useEffect(() => setLeftOpens(!!file), [file]);

  const rowOf = (r: Reason, i: number): ChangeRow => {
    const key = keyOf(r);
    const notes = [r, ...(r.parts ?? [])].map(notesAt);
    const said = rowSaid(notes, rounds);
    const toRead = piles.reads.get(i);
    return {
      key,
      n: i + 1,
      name: r.name,
      open: focus === i,
      pile: piles.same.has(i) ? "same" : piles.reads.has(i) ? "read" : "card",
      accepted: accepted.has(key),
      read: !!toRead && isRead(toRead),
      settled: settled(i, accepted, commented),
      said,
      work:
        said?.turn === "agent" && !accepted.has(key)
          ? rowWork(notes.flat(), rounds, state.agent?.turn)
          : null,
      missed: notReached(r, verdictOf(i)) && !seen.has(seenAs("whole", key)),
    };
  };
  const rows = shelves.flat().flatMap((i) => {
    const r = file?.reasons[i];
    return r ? [rowOf(r, i)] : [];
  });
  const playingName = state.scenarios.active ? state.scenarios.current?.name : undefined;
  const status = state.run?.status;
  const stepNow = status?.state === "running" ? status.step - 1 : null;
  const threadOf = (r: Reason, pieces: ReasonsFile["fragments"]): ReactNode => {
    const whole = [r, ...(r.parts ?? [])];
    return (
      <ChangeThread
        notes={whole.flatMap(notesAt).sort((a, b) => (a.at < b.at ? -1 : 1))}
        pieces={pieces}
        decided={whole.flatMap((x) => x.decisions ?? [])}
        rounds={rounds}
      />
    );
  };
  /** The card of change `i`, `r`: what it says and what its buttons do. */
  const cardOf = (r: Reason, i: number, pieces: ReasonsFile["fragments"]): ReasonCardProps => {
    const key = keyOf(r);
    return {
      id: key,
      reason: r,
      verdict: verdictOf(i),
      way: wayOf(r),
      commands: commandsIn(r),
      playing: playingName === runName(r, i) ? stepNow : null,
      isNew: reachedNew,
      accepted: accepted.has(key),
      main,
      asked:
        askedToShow(r) || (r.parts ?? []).some((p, j) => partsShown[j] !== "yes" && askedToShow(p)),
      writing: box === "whole" && !inLens,
      about: box === "whole" ? about : null,
      draft: draftOn(key),
      thread: threadOf(r, pieces),
      codeOpen,
      lens: !inCard && place && (lensAdds || lensOpen) ? lensOpen : null,
      parts:
        partLines && lines
          ? {
              of: r.name,
              rows: partLines,
              named: lines.named,
              chosen: shownPart ?? lines.chosen,
              writing: typeof box === "number" && !inLens ? box : null,
              onChoose: choosePart,
              onShow: (j) => showPart(i, j),
              onAccept: (j) => acceptPart(i, j),
              onWrite: writeOn,
              onComment: (j, said) => comment(i, said, about, j),
              about: typeof box === "number" ? about : null,
              onWhole: () => setAbout(null),
              onDecision: (j, decision) => writeOn(j, { decision }),
            }
          : null,
      below: !undecided && !codeOpen,
      busy,
      error,
      onMain: () => press(main, i),
      onUndo: () => undo(i),
      onShow: () => showWay(i),
      oldData: state.oldData[runName(r, i)] ?? null,
      onPutBack: seededPoint(state.pair) ? () => putBack(i) : null,
      onLens: () => openLens(actions, lensOpen ? null : place),
      onCode: toggleCode,
      onWrite: (open) => writeOn(open ? "whole" : null),
      onDecision: (decision) => writeOn("whole", { decision }),
      onWhole: () => setAbout(null),
      onComment: (said) => comment(i, said, about),
    };
  };
  /** Under the row of a block in hand: what the agent settled in it, what was said on it, the comment's box. */
  const belowRow = (r: Reason, i: number): ReactNode => {
    const on = box === "whole" ? about : null;
    return (
      <>
        <Decided
          decisions={r.decisions}
          about={on}
          onPick={(decision) => writeOn("whole", { decision })}
        />
        {file && threadOf(r, file.fragments)}
        {box === "whole" && canDecide(state) && (
          <CommentBox
            label={`Comment on «${r.name}»`}
            about={on}
            onWhole={() => setAbout(null)}
            draft={draftOn(keyOf(r))}
            onSend={(said) => comment(i, said, on)}
            onDone={() => writeOn(null)}
          />
        )}
      </>
    );
  };
  const { same, reads, acceptBlock, readOn } = useReasonBlocks(piles, {
    file,
    focus,
    setFocus,
    openNext,
    accepted,
    commented,
    pressed,
    busy,
    error,
    decide,
    say,
    toggleCode,
    openCodeOf: (r) => {
      if (file) actions.openCode({ id: keyOf(r), files: filesOf(r, file), place: null });
    },
    toggleComment: (i) => {
      if (!canDecide(state)) return;
      if (i === focus) writeOn(box === "whole" ? null : "whole");
      // Its box opens once the row is in hand.
      else toWrite.current = true;
    },
    saidOn: (r, i) => {
      const row = rowOf(r, i);
      return row.work ?? row.said?.word;
    },
    below: belowRow,
  });
  return {
    file,
    broken,
    rows,
    card:
      file && focused && focus !== null && !inBlock ? cardOf(focused, focus, file.fragments) : null,
    same,
    reads,
    cardAt,
    blocksAt,
    allDecided,
    saving: pressed.size > 0,
    open: (n) => setFocus(n - 1),
    step,
  };
}
