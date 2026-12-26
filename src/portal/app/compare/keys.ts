// The panel's keys: L — expand / collapse, Shift+L — move, A — accept, C — remark, J / K — next /
// previous (in an open lens — its rows; A and C — at its row J / K stand on); Z the lens. The folds': B the sidebar, T the toolbar, F the
// focus — the shell's listener hears them in the portal's document; here only those a frame forwards.
// Pressed in the portal (useHotkeys: a trusted event of the portal's own document, which
// may decide), or in the site, where the agent forwards them (src/agent/hotkeys.ts): the site's
// code can fake that message, so what a frame's key does is decided by src/compare/inbound.ts —
// the moves come back here (`navigate`), A and C only point at the panel's button — no focus moved
// (`pointDecision`).

import { isCriticalTest } from "../../../basetests/types.js";
import { alikeIn, editIndex, editRows } from "../../../compare/edit-rows.js";
import { type Group, groupByKey, groupIndex, groupsOf, tally } from "../../../compare/groups.js";
import type { KeyId } from "../../../compare/keytable.js";
import { hasLens } from "../../../compare/list.js";
import { pickedEdit, pickedEntry } from "../../../compare/rows.js";
import { outcomeStep } from "../../../compare/step-cause.js";
import { verdictOf } from "../../../review/thread.js";
import { BRANCH_UID, fileUid } from "../../../review/uid.js";
import { foldKey, isShellKey } from "../shell/fold-keys";
import type { PanelLink } from "../shell/folds";
import { groupHasLens } from "./auto-lens";
import { stepCode } from "./code-step";
import { groupMembersStep, insideMember, lensEntry, lensRows, patternRowIds } from "./lens-rows";
import { openGroupLens, openLens, stepRow } from "./lens-view";
import { type CompareActions, type CompareState, canAccept, canDecide } from "./model";
import { askCritical } from "./panel/critical-ask";
import { acceptChosen, acceptInRound, acceptOpen, decide, stepDecision } from "./panel/decide";
import { lastTaken, takeBack } from "./panel/just-accepted";
import { movePanel } from "./panel/layout";
import { stepFile } from "./panel/off-page-files";
import { type ChangeKey, isTold, openReasonLens, pressChangeKey } from "./panel/reason-mode";
import { askStepWrong } from "./panel/step-wrong";
import { attempt, lineOf } from "./review/refusal";
import { isOpenMark, markIn, nextUnseen, viewOf } from "./review/state";
import { unseenOf } from "./review/unseen";
import { stepRows } from "./row-step";

/** The review panel as F folds it: the compare store's `panelOpen` (L), not a fold of its own. */
export const panelLink = (state: CompareState, actions: CompareActions): PanelLink => ({
  folded: !state.panelOpen,
  setFolded: (folded) => actions.setPanelOpen(!folded),
});

/**
 * Z: closes the lens when one is open (an item's or a group's); else opens the lens of the group chosen (its
 * card's «Lens» button: `groupHasLens`), else of the selected item — the one its «lens» button opens (`hasLens`: a
 * reworked element on screen, panel/ItemList.tsx). Nothing with no lens to open.
 */
function toggleLens(state: CompareState, actions: CompareActions) {
  if (state.lensSubject) return openLens(actions, null);
  if (state.openFile !== null) return actions.openFile(null);
  if (state.dataBand) return actions.openData(null);
  // On a test item Z is card B (the whole failure and diff over the canvas), and closes it.
  if (state.testCard) return actions.openTestCard(null);
  // A branch told as reasons: the open change's place, as its card's «Lens».
  if (openReasonLens()) return;
  const picked = pickedEntry(state.selection);
  if (state.entries.some((e) => e.uid === picked && e.kind === "test")) {
    return actions.openTestCard(picked);
  }
  const key = decide.get().chosen;
  const group = groupByKey(state.entries, key);
  if (group && groupHasLens(group, state.entries)) return openGroupLens(actions, group.key);
  const alike = alikeAt(state);
  if (alike) return openGroupLens(actions, alike.key);
  const uid = picked;
  const entry = state.entries.find((e) => e.uid === uid);
  if (entry && hasLens(entry)) return openLens(actions, entry.uid);
  // On a data item Z is its band «Data» over the canvas.
  if (entry?.kind === "data") return actions.openData(entry.uid);
}

/** The elements the chosen edit changed alike on the page in front: its card's «Lens» is over all of them. */
function alikeAt(state: CompareState): Group | undefined {
  const uid = pickedEdit(state.selection);
  const review = state.review?.review;
  const index = review && editIndex(review.items, review.rounds.at(-1)?.n ?? 0);
  if (!uid || !index) return undefined;
  const row = editRows(
    state.entries,
    index,
    state.path,
    undefined,
    state.alone,
    state.landed,
  ).here.find((r) => r.uid === uid);
  return row && alikeIn(row);
}

/**
 * Shift+↓ / ↑ (`rows`) in an open lens walk its rows; false — no lens is open, they walk the list. J / K (not `rows`) stay on the
 * items: in an item's lens they are not taken here; in a group's lens — opened by hand, it never opens by itself — they
 * go member to member, the group's items (into each; the exemplar — back). A group's rows are what is shown — the pattern's lines
 * on the exemplar, the member's own changes inside it; frames (C) — the pattern's lines.
 */
function walkLens(state: CompareState, actions: CompareActions, by: 1 | -1, rows = false): boolean {
  const group = state.lensGroup;
  if (group?.shape === "frames" && !rows) return false;
  if (group?.shape === "frames" || (group && rows && !insideMember(group))) {
    stepRow(patternRowIds(group), by);
    return true;
  }
  if (group && !rows) {
    const uid = groupMembersStep(group, by);
    if (uid) actions.pickInGroupLens(uid);
    return true;
  }
  if (!rows) return false;
  const entry = lensEntry(state);
  if (!entry) return false;
  stepRow(
    lensRows(entry, state.entries).map((r) => r.id),
    by,
  );
  return true;
}

/** J / K with a file open: the next or previous file of the panel's list; at its end the file stays. Always taken. */
function goFile(state: CompareState, actions: CompareActions, by: 1 | -1): true {
  const to = stepFile(state, by);
  if (to !== null) actions.openFile(to);
  return true;
}

/** J / K: in what stands open by itself first, then on. Always taken. */
function walk(state: CompareState, actions: CompareActions, by: 1 | -1): true {
  // A file open in the strip — the next file of «Off the page» (stopping at its ends).
  if (state.openFile !== null) return goFile(state, actions, by);
  // The band «Data» open — its changes.
  if (state.dataBand && stepCode(by)) return true;
  // The selected data item's rows, then the list; a branch told as reasons is walked by its changes, not by the list's items.
  if (!isTold(state.view?.hash) && stepRows(by)) return true;
  return walkOn(state, actions, by);
}

/**
 * On from where the person is: in the lens open by hand, else to the next change of a branch told as reasons, else to the next
 * decision of «Decide» on screen (decide.ts: a group is one), else to the next item.
 */
function walkOn(state: CompareState, actions: CompareActions, by: 1 | -1, rows = false): true {
  if (walkLens(state, actions, by, rows)) return true;
  if (pressChangeKey(by > 0 ? "next" : "prev", state.view?.hash)) return true;
  if (stepDecision(by, state, actions)) return true;
  if (by > 0) actions.next();
  else actions.prev();
  return true;
}

/** The keys that only move around the screen; false — not one of them. */
export function navigate(key: KeyId, state: CompareState, actions: CompareActions): boolean {
  switch (key) {
    case "panel":
      actions.setPanelOpen(!state.panelOpen);
      return true;
    case "fold-sidebar":
    case "fold-toolbar":
    case "focus":
      return foldKey(key, panelLink(state, actions));
    case "lens":
      toggleLens(state, actions);
      return true;
    // The open change's own D is asked before (`pressKey`); with none open the strip is still closed by it.
    case "code":
      if (state.changeCode) actions.openCode(null);
      return state.changeCode !== null;
    case "move-panel":
      movePanel();
      return true;
    // J / K (and ↓ ↑) stay on the items whatever lens is open; Shift+↓ / ↑ walk its rows, and with no lens open — what J / K do.
    case "next":
      return walk(state, actions, 1);
    case "prev":
      return walk(state, actions, -1);
    case "row-next":
      return walkOn(state, actions, 1, true);
    case "row-prev":
      return walkOn(state, actions, -1, true);
    default:
      return false;
  }
}

/**
 * Carry out a key of the portal's own document: the panel's, and the screen's own (` version,
 * H highlight, M mirroring, S view); false — not one of them (R is the record button's).
 */
export function pressKey(key: KeyId, state: CompareState, actions: CompareActions): boolean {
  // A and C work on a selected task as on an entry.
  const item = state.selection?.uid ?? null;
  // A branch told as reasons is decided by its open change: whose the key is, its block says (panel/reason-mode.ts).
  const ofChange = (k: ChangeKey) => pressChangeKey(k, state.view?.hash);
  switch (key) {
    case "accept": {
      // On an older commit A decides nothing (`canDecide`).
      if (!canDecide(state)) return true;
      // Neither version answers — A accepts nothing (the controller's `say` refuses too).
      if (!canAccept(state)) return true;
      if (ofChange("accept")) return true;
      // A group chosen under «Decide»: A accepts its open members (decide.ts).
      if (state.review && acceptChosen(state, actions)) return true;
      if (!state.review) return true;
      const view = viewOf(state.review, state.branchmap?.round);
      // A decides what the lens shows whole — a group's lens on its exemplar: the group's members not
      // accepted yet; else the element (a change alone is the row's «⋯»).
      const group = state.lensGroup;
      // Of one edit they are one decision: A is the edit's, below.
      const apart = pickedEdit(state.selection) === null;
      const shown = apart && group?.shape === "exemplar" && !insideMember(group) ? group : null;
      const whole = shown ? groupByKey(state.entries, shown.key) : undefined;
      if (whole) {
        // the open members, as the card's and the band's «✓ Accept N» take them (`tally`)
        void acceptOpen(actions, tally(whole, (uid) => markIn(view, uid).verdict).open);
        return true;
      }
      if (!item) return true;
      const accepted = state.review.review.items.some(
        (i) => i.id === item && verdictOf(i) === "accepted",
      );
      // A on a critical test item only opens its question — «Accept critical…» is its own answer.
      const entry = state.entries.find((e) => e.uid === item);
      if (!accepted && entry && isCriticalTest(entry)) {
        askCritical(item);
        return true;
      }
      // Under «Round N» A goes on to the tab's next open item.
      if (acceptInRound(item, (uid) => isOpenMark(markIn(view, uid)), actions)) return true;
      // Already accepted: A only goes on to the next item nobody has looked at — one accepted without seeing it and on screen
      // since is accepted again, as its button does.
      if (accepted && unseenOf(state, item) !== "seen-since") {
        const next = nextUnseen(state.entries, state.review, item, state);
        if (next) actions.select(next);
      } else void attempt(lineOf("item", item), () => actions.accept(item));
      return true;
    }
    case "undo-accept": {
      // U: the top row of «Just accepted» — the newest accept still standing (just-accepted.ts); none — nothing.
      if (!state.review || !canDecide(state)) return true;
      if (ofChange("undo-accept")) return true;
      const groups = groupsOf(state.entries);
      const top = lastTaken(
        viewOf(state.review, state.branchmap?.round),
        new Map(state.entries.map((e) => [e.uid, e])),
        groupIndex(groups),
        1,
        editIndex(state.review.review.items, state.review.review.rounds.at(-1)?.n ?? 0) ??
          undefined,
      )[0];
      if (top) void attempt(lineOf("taken", top.key), () => takeBack(top, actions));
      return true;
    }
    case "remark": {
      if (!state.review || !canDecide(state)) return true;
      if (ofChange("remark")) return true;
      // No item in hand — C is about the open file, else about the whole branch (the box always has a subject).
      if (!item) {
        actions.comment(state.openFile !== null ? fileUid(state.openFile) : BRANCH_UID);
        return true;
      }
      // On a step of another outcome C is «✗ Wrong — comment», its card's form with the ready words.
      const entry = state.entries.find((e) => e.uid === item);
      if (entry && outcomeStep(entry)) {
        askStepWrong(item);
        return true;
      }
      // C is about the element whole; a change alone — the row's «⋯».
      actions.comment(item);
      return true;
    }
    case "code":
      return ofChange("code") || navigate(key, state, actions);
    case "toggle-side":
      actions.toggleTop();
      return true;
    case "toggle-highlight":
      actions.toggleHighlight();
      return true;
    case "toggle-mirror":
      actions.toggleMirror();
      return true;
    case "toggle-mode":
      actions.toggleMode();
      return true;
    default:
      // The shell's keys of the portal's own document (the folds', «?») are the shell's listener's
      // (shell/fold-keys.ts): one listener per key, whichever was added first.
      return !isShellKey(key) && navigate(key, state, actions);
  }
}
