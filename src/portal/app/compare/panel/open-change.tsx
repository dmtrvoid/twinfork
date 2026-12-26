// The open change of a branch told as reasons: which one it is, what of it is on screen, and everything that is done on it — by
// its card (Reasons.tsx), by the folded panel's rail and bar (RailChanges.tsx, Panel.tsx), by the buttons under the lens and by
// the keys (reason-mode.ts). It is of the pair, not of the list that draws it: the panel folded, the change stays open. Opening one
// plays its steps in both versions by itself (beyond the change in the branch alone); «Accept» (A) takes it whole — with the code
// it needs —, a comment sends it to the agent, and either opens the next one still to decide.
import {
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
import { hasLens, onScreen } from "../../../../compare/list.js";
import { type Place, placeOf } from "../../../../compare/look-entry.js";
import { partOf, partUid } from "../../../../compare/parts-here.js";
import type { ElementBoxes } from "../../../../compare/session.js";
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
import { standOf } from "../../../../review/told.js";
import type { LinesAt, Round } from "../../../../review/types.js";
import { BRANCH_UID } from "../../../../review/uid.js";
import type { ResultLine } from "../../../../scenarios/replay-types.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { keeper } from "../../../keeper";
import { modalLayerOpen } from "../../shell/layers";
import { useLensAdds } from "../auto-lens";
import { useIsWide } from "../hooks";
import { openLens } from "../lens-view";
import { useCompare } from "../model";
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
import { useCount, useReviewView } from "../review/state";
import { type RowWork, rowWork } from "./agent-work";
import { ChangeThread } from "./ChangeThread";
import {
  type About,
  type Draft,
  decisionIn,
  linesIn,
  NOTHING_TYPED,
  type SaidText,
} from "./CommentBox";
import { rowSaid } from "./change-notes";
import type { PartLine } from "./PartsList";
import { notReached, notSeen, type ReasonCardProps } from "./ReasonCard";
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
  setSiteDecision,
  setSiteHands,
  setTold,
} from "./reason-mode";

/** One for every drawing before the review is told. */
const NO_ROUNDS: readonly Round[] = [];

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
  accepted: boolean;
  /** Accepted, and nobody saw it: the review's word, or the press that has not been answered yet. */
  unseen: boolean;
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
  rows: readonly ChangeRow[];
  /** The open one as its card draws it; null — none is open. */
  card: ReasonCardProps | null;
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
    ReadonlyMap<string, { on: boolean; press: number; at: string; unseen: boolean }>
  >(new Map());
  /** The changes accepted without being seen, by number: the review's word. */
  const unseenRows = useCount().told?.accepted.filter((r) => r.unseen);
  const presses = useRef(0);
  const waiting = useRef(pressed);
  waiting.current = pressed;
  const kept = view?.accepted;
  const accepted = useMemo<ReadonlySet<string>>(() => {
    const now = new Set(kept);
    for (const [key, { on }] of pressed)
      if (on) now.add(key);
      else now.delete(key);
    return now;
  }, [kept, pressed]);
  const taken = useRef(accepted);
  taken.current = accepted;
  /** The versions the open change was played on; null — it has just opened. */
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
  /** Nothing left to decide on it: accepted, or a comment on it waits for the agent — whole or part by part. */
  const settled = (i: number, taken: ReadonlySet<string>, said: ReadonlySet<string>): boolean => {
    const r = file?.reasons[i];
    if (!r) return true;
    return standOf({ key: keyOf(r), parts: (r.parts ?? []).map(keyOf) }, taken, said) !== "open";
  };
  /** The next one still to decide after `i`, then from the top; none — all are decided, nothing is open. */
  const openNext = (i: number, taken: ReadonlySet<string>, said: ReadonlySet<string>) => {
    const n = file?.reasons.length ?? 0;
    const order = Array.from({ length: n }, (_, k) => (i + 1 + k) % n);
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
  /**
   * The way of a reason, or of its part that is on a screen of its own, played in both versions: `quick` — as a change that
   * opened by itself; `slow` — each step pointed at first (compare/showing.ts).
   */
  const show = (i: number, how: "quick" | "slow", j?: number) => {
    const r = file?.reasons[i];
    const of = j === undefined ? r : r?.parts?.[j];
    if (!file || !of?.scenario) return;
    played.current = `${hash}@${sha}`;
    if (j === undefined) before.current = verdictOf(i);
    const name = j === undefined ? runName(of, i) : runName(of, i, j);
    const { start, steps, look } = of.scenario;
    partWay.current = j === undefined || !look ? null : { name, look };
    const place = look ? { place: look, code: codeOf(file, i, j) } : {};
    const play = () =>
      actions.playScenarios(
        [{ name, start, steps, beyond: true, show: true, ...place }],
        how === "slow" ? "step" : "all",
      );
    // The page stays in the windows, dimmed, until the one the change starts from is drawn. In the middle of a walk there is no
    // page to keep: the way of this change takes its place at once.
    if (state.scenarios.active) play();
    else keepPage(Math.min(2, window.devicePixelRatio), play);
    leavePlace();
  };
  /** What is chosen on the site is of the place left behind; its lens would stand over what is shown next. */
  const leavePlace = () => {
    if (state.selection || state.lensSubject) actions.select(null);
  };
  // Another change opened, or none is left to: the site is lit by the open one or by nothing — whether or not a way leads to it.
  // It plays anew however it was opened, and the verdict it has is of a walk before. Before the effect that plays it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once a change opened; the rest is read as it is then
  useEffect(() => {
    if (!file) return;
    played.current = null;
    placed.current = null;
    before.current = focus === null ? undefined : verdictOf(focus);
    leavePlace();
    if (!focused?.scenario) dropPage();
    // The walk to the one before goes on no longer; a way of its own takes its place by itself.
    if (!focused?.scenario && (state.scenarios.active || state.showing)) actions.stopRun();
  }, [focus]);
  // The reason in focus plays by itself once the versions answer: open it, and both are already there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `show` is this render's; the trigger is the focus
  useEffect(() => {
    if (focus === null || !can || readAt !== (sha ?? null) || played.current === `${hash}@${sha}`)
      return;
    show(focus, "quick");
  }, [focus, can, hash, sha, readAt]);

  // The walk is done: the reason opens with the lens. A place base has too — its item selected, the automatic lens opens on it
  // with both versions side by side; a page only the branch has — the session shows it alone, the «NEW» panel where the lens stands.
  const focused = focus !== null ? file?.reasons[focus] : undefined;
  inFocus.current = focused?.name ?? null;
  const verdictOf = (i: number) => {
    const r = file?.reasons[i];
    return r ? state.scenarios.verdicts[runName(r, i)] : undefined;
  };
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
  /** The change is still to be chosen in the list, once the window is back. */
  const [toChoose, setToChoose] = useState(false);
  const reachedNew = arrived && state.lone === "branch";
  const met = state.diff.state !== "loading" && !state.held;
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
    // The window goes out round the place first. The person writing, or deciding in a dialog, is not taken from it.
    const look = lookOf(focused);
    if (look && !boxShown && !modalLayerOpen()) actions.showPlace(look);
    setToChoose(!state.lone && !focused.parts?.length);
  }, [verdictNow, state.scenarios.active, met, focused, hash]);
  // A part on a screen of its own, shown by its row: the same, and nothing is chosen.
  const partWay = useRef<{ name: string; look: Place } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the part's way is walked
  useEffect(() => {
    const way = partWay.current;
    const verdict = way && state.scenarios.verdicts[way.name];
    if (!way || !verdict || state.scenarios.active || (verdict.ok && !met)) return;
    partWay.current = null;
    if (verdict.ok && !boxShown && !modalLayerOpen()) actions.showPlace(verdict.byCode ?? way.look);
  }, [state.scenarios, met]);
  // …and once it is back the change is chosen: a reason with parts has its parts for a lens; one thing — the list's item where
  // it is, the automatic lens on it.
  const shown = state.showing !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the window is back; the entries are read as they are then
  useEffect(() => {
    if (!toChoose || shown) return;
    setToChoose(false);
    // Chosen meanwhile by the person — theirs stays; its code is read — no lens takes its place.
    if (state.selection || codeOpen) return;
    // Of what is on screen: the same name may stand in another state of the page too, and the choice is of what was shown.
    const item = placeOf(placeNow, state.entries.filter(onScreen));
    if (item) actions.selectShown(item.uid);
  }, [toChoose, shown]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another reason in focus — its place is still to be found
  useEffect(() => {
    setEnded(null);
    partWay.current = null;
    setToChoose(false);
    writeOn(null);
    setShownPart(null);
  }, [focus]);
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
  const focusKey = focused ? keyOf(focused) : null;
  /** The open change's number. */
  const n = (focus ?? -1) + 1;
  /** What the review refused of the open change: an accept or its taking back, by any entry, else a comment. */
  const error = useRefusal(...(focusKey ? [lineOf("change", focusKey)] : [])) ?? notSaid;
  const inCard = listed !== null && listed.of === focusKey && listed.is && !reachedNew;
  const adds = useLensAdds(useIsWide());
  const here = state.parts?.of === focusKey ? state.parts : null;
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
  const partLines: PartLine[] | null =
    inCard && lines
      ? lines.parts.map((p, j) => ({
          name: p.name,
          kind: p.kind,
          accepted: !!focused?.parts?.[j] && accepted.has(keyOf(focused.parts[j])),
          zooms: p.kind !== null && adds(p.boxes),
          elsewhere: !!focused?.parts?.[j]?.scenario,
          decisions: focused?.parts?.[j]?.decisions,
        }))
      : null;
  /** The parts that were on the screen since this telling of the change opened: the page may go on from there, they have been seen. */
  const [metParts, setMetParts] = useState<{ of: string; at: number[] }>({ of: "", at: [] });
  const metOf = `${focusKey}@${readAt}`;
  useEffect(() => {
    const now = here?.parts.flatMap((p, j) => (p.kind ? [j] : [])) ?? [];
    setMetParts((was) => {
      const at = was.of === metOf ? was.at : [];
      const more = now.filter((j) => !at.includes(j));
      return more.length || was.of !== metOf ? { of: metOf, at: [...at, ...more] } : was;
    });
  }, [here, metOf]);
  /** The change's screen came, and the part was on it neither by its words nor by its code: nobody has seen it. */
  const away = useMemo(
    () =>
      (focused?.parts ?? []).map(
        (p, j) => !p.scenario && lines?.parts[j]?.kind === null && !metParts.at.includes(j),
      ),
    [focused, lines, metParts],
  );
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
  const partPlaces = useMemo(
    () =>
      (focused?.parts ?? []).map((p, j): Place | undefined => {
        const own = p.scenario && focus !== null && verdicts[runName(p, focus, j)]?.byCode;
        return here?.parts[j]?.byCode ?? p.look ?? (own || p.scenario?.look);
      }),
    [focused, focus, here, verdicts],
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
      whole: placeNow ?? null,
      listed: inCard,
      parts: (focused.parts ?? []).map((p, j) => ({
        name: p.name,
        look: p.scenario ? null : (p.look ?? null),
        accepted: accepted.has(keyOf(p)),
        ...(p.scenario ? {} : { code: codeOf(file, focus, j) }),
      })),
    });
  }, [
    file,
    focus,
    focused,
    focusKey,
    placeNow,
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
        accepted: accepted.has(keyOf(r)),
        pieces: piecesNamed(r.fragments, file),
      })),
      open: focusKey ? { n, look: codePlace } : null,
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
  const place = useMemo(() => {
    if (!focused || !arrived) return null;
    const drawn = state.entries.filter(hasLens);
    const at = (look: Place | undefined) => placeOf(look, drawn)?.uid;
    const parts = (focused.parts ?? []).map((p, j) => ({
      look: partPlaces[j],
      taken: accepted.has(keyOf(p)),
    }));
    for (const p of [...parts.filter((x) => !x.taken), ...parts.filter((x) => x.taken)]) {
      const uid = at(p.look);
      if (uid) return uid;
    }
    return at(placeNow) ?? null;
  }, [focused, placeNow, partPlaces, arrived, state.entries, accepted, keyOf]);
  const lensOpen = state.lensSubject !== null;
  // The part whose place the lens stands on; -1 — none (or the change is one thing).
  const lensUid = state.lensSubject?.kind === "item" ? state.lensSubject.uid : null;
  const lensPart = useMemo(() => {
    if (!lensUid || !focused?.parts?.length) return -1;
    const own = partOf(lensUid);
    if (own !== null) return own;
    const drawn = state.entries.filter(hasLens);
    return partPlaces.findIndex((look) => placeOf(look, drawn)?.uid === lensUid);
  }, [lensUid, focused, partPlaces, state.entries]);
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
  const lensAdds = !!place && adds(state.boxes[place], !!state.inState[place]);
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
    walking || shown || toChoose || (!endedHere && !!focused?.scenario && can && focus !== null);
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
  const walked = verdictNow && !verdictNow.ok ? "stopped" : !!verdictNow;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what makes the card another size
  useLayoutEffect(() => {
    cardAt.current?.scrollIntoView({ block: "nearest" });
  }, [focus, box, about, walked, place === null, inCard, file, state.panelOpen]);

  // The lens of the reason in focus: the branch alone when new; its parts' rows, marked as they are decided.
  useEffect(() => {
    if (!focused || inCard || undecided || codeOpen) return setNewPlace(null);
    const parts = focused.parts?.length
      ? focused.parts.map((p, j) => ({
          name: p.name,
          here: !p.scenario,
          lost: walked === "stopped" || !!away[j],
          accepted: accepted.has(keyOf(p)),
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
  }, [focused, placeNow, reachedNew, accepted, keyOf, inCard, undecided, codeOpen, walked, away]);
  // This render's own: what a row does is done with what is known now.
  useEffect(() =>
    setPartHands(
      focus === null
        ? null
        : {
            accept: (j) => acceptPart(focus, j),
            show: (j) => show(focus, "quick", j),
            comment: (j, said, on) => comment(focus, said, on, j),
            choose: choosePart,
          },
    ),
  );
  // The buttons over the site: the open change's, or those of the part they stand at.
  useEffect(() => {
    if (focus === null || !focused) {
      setSiteDecision(null);
      return setSiteHands(null);
    }
    const p = focused.parts?.[sitePart];
    const j = p ? sitePart : undefined;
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
      unseen: !p && notSeen(focused, verdictNow),
      way: !!focused.scenario,
    });
    setSiteHands({
      accept: () => (j === undefined ? accept(focus) : acceptPart(focus, j)),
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
      setLeftOpens(null);
    },
    [],
  );

  /**
   * The keys of a reason accepted, or taken back: shown at once, said to the keeper; one that did not get there is as it was,
   * and the reason's card says why.
   */
  const decide = (r: Reason, keys: readonly string[], on: boolean, unseen = false) => {
    const press = ++presses.current;
    const at = new Date().toISOString();
    setPressed(
      (was) => new Map([...was, ...keys.map((k) => [k, { on, press, at, unseen }] as const)]),
    );
    const write = async () => {
      try {
        await actions.acceptChanges(keys, on, unseen);
      } catch (e) {
        // Pressed again meanwhile: that press has its own answer to come.
        if (keys.some((k) => waiting.current.get(k)?.press === press)) throw e;
      }
    };
    void attempt(lineOf("change", keyOf(r)), write).then(() =>
      setPressed((was) => new Map([...was].filter(([, x]) => x.press !== press))),
    );
  };
  /** The keys taken; nothing left to decide on the reason — the next one opens. `unseen` — not all they are of was seen. */
  const take = (i: number, keys: string[], unseen: boolean) => {
    const r = file?.reasons[i];
    if (!r || !keys.length) return;
    const next = new Set([...accepted, ...keys]);
    decide(r, keys, true, unseen);
    if (settled(i, next, commented)) openNext(i, next, commented);
  };
  // A reason whole: with parts — «Accept all», the reason's key and each part's. One already accepted — on to the next.
  const accept = (i: number) => {
    const r = file?.reasons[i];
    if (!r || !file) return;
    if (accepted.has(keyOf(r))) return openNext(i, accepted, commented);
    const part = i === focus && away.some((x, j) => x && !accepted.has(keyOf(r.parts?.[j] ?? r)));
    take(i, allKeys(r, file.fragments), notSeen(r, verdictOf(i)) || part);
  };
  const undo = (i: number) => {
    const r = file?.reasons[i];
    if (r && file) decide(r, allKeys(r, file.fragments), false);
  };
  /** The newest accept, taken back, and its change opened: the one just pressed counts before the review has it. */
  const undoNewest = () => {
    const now = [...pressed].map(([key, { on, at }]) => ({
      key,
      type: on ? ("accept" as const) : ("unaccept" as const),
      at,
    }));
    const newest = newestAccept(
      mergedChanges({ changes: now }, state.review?.review ?? {}),
      changes,
    );
    if (!newest) return;
    decide(newest.change.reason, newest.keys, false);
    setFocus(newest.change.n - 1);
  };
  const acceptPart = (i: number, j: number) => {
    const r = file?.reasons[i];
    const part = r?.parts?.[j];
    if (r && part && file && !accepted.has(keyOf(part)))
      take(
        i,
        partKeys(r, j, accepted, file.fragments),
        // A part on a screen of its own was seen by its own way, any other by the change's.
        part.scenario
          ? notSeen(part, state.scenarios.verdicts[runName(part, i, j)])
          : notSeen(r, verdictOf(i)) || (i === focus && !!away[j]),
      );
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
  /** «Show the way»: the whole change's, whatever part was shown last. */
  const showWay = (i: number) => {
    setShownPart(null);
    show(i, "slow");
  };
  const ask = (i: number) => {
    const v = verdictOf(i);
    const why = v && !v.ok && (v.detail ?? `it stopped at step ${v.stoppedAt}`);
    const text = why ? LADDER_WORDS.askShowFixNote(why) : LADDER_WORDS.askShowNote;
    return comment(i, { text, ready: null }, null, undefined, true);
  };

  /**
   * The change after the open one, or before it, the decided too; at the ends it stays. None open — the first, or the last. While a
   * way is recorded it stays as well: a change that opens plays, and the recording is the person's.
   */
  const step = (by: 1 | -1) => {
    const n = file?.reasons.length ?? 0;
    if (state.recording || !n) return;
    setFocus((at) => (at === null ? (by > 0 ? 0 : n - 1) : Math.min(Math.max(at + by, 0), n - 1)));
  };

  // A, U, C, D, R, J and K are the open change's (keys.ts asks, by reason-mode.ts). R stays the recording's while one goes on, and where
  // there is no way to play. U is the card's «Undo accept»; on a change not accepted, or with none open, — the newest accept.
  const onKey = (key: ChangeKey): boolean => {
    if (key === "undo-accept") {
      if (focus !== null && focused && accepted.has(keyOf(focused))) undo(focus);
      else undoNewest();
      return true;
    }
    if (key === "next" || key === "prev") {
      step(key === "next" ? 1 : -1);
      return true;
    }
    if (focus === null) return false;
    // With the lens, or the card at the place, on a part A is that part's, as the button beside it: never more than what it names.
    if (key === "accept" && sitePart >= 0) acceptPart(focus, sitePart);
    else if (key === "accept") accept(focus);
    else if (key === "remark") writeOn(siteOn);
    else if (key === "code") toggleCode();
    else if (focused?.scenario && !state.recording) show(focus, "slow");
    else return false;
    return true;
  };
  useEffect(() => setChangeKeys(file ? onKey : null));
  useEffect(() => setChangeOpener(file ? (n) => setFocus(n - 1) : null), [file]);
  // «1 left» in the head: the next one to decide, brought in sight when it is the open one already.
  useEffect(() =>
    setLeftOpens(
      file
        ? () => {
            openNext(focus ?? -1, accepted, commented);
            cardAt.current?.scrollIntoView({ block: "nearest" });
          }
        : null,
    ),
  );

  const reasons = file?.reasons ?? [];
  const rows = reasons.map((r, i): ChangeRow => {
    const key = keyOf(r);
    const notes = [r, ...(r.parts ?? [])].map(notesAt);
    const said = rowSaid(notes, rounds);
    return {
      key,
      n: i + 1,
      name: r.name,
      open: focus === i,
      accepted: accepted.has(key),
      unseen: !!pressed.get(key)?.unseen || !!unseenRows?.some((row) => row.n === i + 1),
      settled: settled(i, accepted, commented),
      said,
      work:
        said?.turn === "agent" && !accepted.has(key)
          ? rowWork(notes.flat(), rounds, state.agent?.turn)
          : null,
      missed: notReached(r, verdictOf(i)),
    };
  });
  const playingName = state.scenarios.active ? state.scenarios.current?.name : undefined;
  const status = state.run?.status;
  const stepNow = status?.state === "running" ? status.step - 1 : null;
  /** The card of change `i`, `r`: what it says and what its buttons do. */
  const cardOf = (r: Reason, i: number, pieces: ReasonsFile["fragments"]): ReasonCardProps => {
    const key = keyOf(r);
    const whole = [r, ...(r.parts ?? [])];
    return {
      id: key,
      reason: r,
      verdict: verdictOf(i),
      playing: playingName === runName(r, i) ? stepNow : null,
      isNew: reachedNew,
      accepted: accepted.has(key),
      asked: commented.has(key) && notesAt(r).some((n) => n.fix && !isAnswered(n)),
      writing: box === "whole" && !inLens,
      about: box === "whole" ? about : null,
      draft: draftOn(key),
      thread: (
        <ChangeThread
          notes={whole.flatMap(notesAt).sort((a, b) => (a.at < b.at ? -1 : 1))}
          pieces={pieces}
          decided={whole.flatMap((x) => x.decisions ?? [])}
          rounds={rounds}
        />
      ),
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
              onShow: (j) => {
                if (typeof box === "number") writeOn(null);
                setShownPart(j);
                show(i, "quick", j);
              },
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
      onAccept: () => accept(i),
      onUndo: () => undo(i),
      onAsk: () => ask(i),
      onShow: () => showWay(i),
      onLens: () => openLens(actions, lensOpen ? null : place),
      onCode: toggleCode,
      onWrite: (open) => writeOn(open ? "whole" : null),
      onDecision: (decision) => writeOn("whole", { decision }),
      onWhole: () => setAbout(null),
      onComment: (said) => comment(i, said, about),
    };
  };
  return {
    file,
    broken,
    rows,
    card: file && focused && focus !== null ? cardOf(focused, focus, file.fragments) : null,
    cardAt,
    allDecided,
    saving: pressed.size > 0,
    open: (n) => setFocus(n - 1),
    step,
  };
}
