// The decisions about the branch the compare screen opens over itself, driven by `state.sheet`: Summary, «Send back to
// agent», merge and discard — each in its container (DecisionShell.tsx: a dialog in the middle, a bottom sheet in the
// narrow window). The item's and the objection's sheets are gone: the composer (Composer.tsx) took them.
import { type Sheet as Decision, useCompare } from "../model";
import { DecisionShell } from "./DecisionShell";
import { DiscardBody, MergeBody, ReturnBody, StartOverBody } from "./Decisions";
import { SummaryBody } from "./SummaryBody";

const is = (sheet: Decision | null, kind: Decision["kind"]) => sheet?.kind === kind;

/** The mount point of the decisions' dialogs on the compare screen (CompareScreen.tsx). */
export function ReviewSheets() {
  const { state } = useCompare();
  const sheet = state.sheet;
  return (
    <>
      <DecisionShell open={is(sheet, "summary")} width={500}>
        <SummaryBody />
      </DecisionShell>
      <DecisionShell open={is(sheet, "return")} width={480}>
        <ReturnBody />
      </DecisionShell>
      <DecisionShell open={is(sheet, "merge")} alert width={480}>
        <MergeBody />
      </DecisionShell>
      <DecisionShell open={is(sheet, "start-over")} alert width={440}>
        <StartOverBody />
      </DecisionShell>
      <DecisionShell open={is(sheet, "discard")} alert>
        <DiscardBody />
      </DecisionShell>
    </>
  );
}
