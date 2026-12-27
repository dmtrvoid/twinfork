// The blocks under the cards of the branch's edits: what does not differ — one accept —, and what cannot be shown — read. What they
// do; how they look — PileBlocks.tsx, which rows they have — edit-blocks.ts. The row in hand has its conversation in it.
import { useState } from "react";
import type { EditRow } from "../../../../compare/edit-rows.js";
import { pickedEdit } from "../../../../compare/rows.js";
import type { ReadRow, ReadWhy } from "../../../../review/types.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { acceptBlock, asking, askTextOf, readOn } from "../main-act";
import { useCompare } from "../model";
import { CardComposer } from "../review/Composer";
import { RecordWay } from "../review/MainButton";
import { attempt, lineOf, useRefusal } from "../review/refusal";
import { markIn, useReviewView } from "../review/state";
import { Thread } from "../review/Thread";
import { EditTitle, ReplayChecks } from "./EditCard";
import { ConnectAgent } from "./EditWhere";
import type { EditBlocks as Blocks } from "./edit-blocks";
import {
  type BlockLine,
  type BlockRow,
  ReadBlock,
  readLines,
  SameBlock,
  sameLines,
} from "./PileBlocks";
import { taking } from "./pile-lines";
import { type CardMode, opens } from "./RowParts";

/** What a scenario of the agent, or the person's own way, could still show. */
const SHOWABLE: ReadonlySet<ReadWhy["is"]> = new Set([
  "missed",
  "reach-unknown",
  "tests-differ",
  "tests-silent",
  "no-way",
]);

export function EditBlocks({
  blocks: { same, reads },
  rows,
  mode,
}: {
  blocks: Blocks;
  /** The edits of the list: each has its number there. */
  rows: readonly EditRow[];
  mode: Exclude<CardMode, "aside">;
}) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const [busy, setBusy] = useState(false);
  const refused = {
    same: useRefusal(...same.map((r) => lineOf("item", r.id))),
    reads: useRefusal(...reads.map((r) => lineOf("item", r.id))),
  };
  const byUid = new Map(rows.map((r) => [r.uid, r]));
  const inHand = pickedEdit(state.selection);
  const { agent } = state;

  const during = async (write: Promise<unknown>) => {
    setBusy(true);
    await write;
    setBusy(false);
  };
  /** The row in hand, else the one given, taken in hand: whose code and whose comment a button of the block is. */
  const handOf = (ids: readonly string[], first: string | undefined): string | undefined => {
    if (inHand !== null && ids.includes(inHand)) return inHand;
    if (first !== undefined) actions.select(first);
    return first;
  };
  const code = (uid: string | undefined) => {
    const file = uid && byUid.get(uid)?.edit.parts[0]?.file;
    if (file) actions.openFile(state.openFile === file ? null : file);
  };
  const comment = (uid: string | undefined) => {
    if (uid) actions.comment(uid, { question: false });
  };
  const draw = <R extends { id: string }>(of: readonly R[], lines: (r: R) => BlockLine[]) =>
    of.flatMap((r): Array<R & BlockRow> => {
      const row = byUid.get(r.id);
      if (!row) return [];
      const current = r.id === inHand;
      const below = current && opens(mode) && (
        <>
          <ReplayChecks edit={row.edit} className="mt-1.25" />
          <Thread id={r.id} className="mt-1.75" />
          <CardComposer id={r.id} />
        </>
      );
      return [
        { ...r, n: row.n, name: <EditTitle edit={row.edit} />, current, lines: lines(r), below },
      ];
    });

  const sameIds = same.map((r) => r.id);
  const readIds = reads.map((r) => r.id);
  const unread = reads.find((r) => !r.read)?.id ?? readIds[0];
  // Of those the agent has not answered for yet: a word it owes is not asked for twice.
  const toAsk = reads.filter(
    (r) => r.why.is !== "cannot" && !r.asked && markIn(view, r.id).verdict !== "remark",
  );
  const askAll = async () => {
    for (const r of toAsk) {
      const edit = byUid.get(r.id)?.edit;
      if (!edit) continue;
      const input = asking(askTextOf(edit, r));
      if (!(await attempt(lineOf("item", r.id), () => actions.say(r.id, input)))) return;
    }
  };
  const linesOf = (r: ReadRow): BlockLine[] => {
    const said = byUid.get(r.id)?.edit.refactoring;
    return [
      ...readLines(r, Date.now()),
      ...(said ? [{ text: LADDER_WORDS.agentSays(said), tone: "said" as const }] : []),
    ];
  };
  const showable = reads.some((r) => SHOWABLE.has(r.why.is));
  return (
    <div className="flex flex-col gap-1.25 pt-2.5" data-testid="edit-blocks">
      <SameBlock
        rows={draw(same, sameLines)}
        busy={busy}
        error={refused.same}
        onPick={actions.select}
        onAccept={(on) => {
          const ids = (on ? taking(same) : same).map((r) => r.id);
          void during(acceptBlock(ids, on, sameIds[0] ?? "", state, actions));
        }}
        onCode={() => code(handOf(sameIds, sameIds[0]))}
        onComment={() => comment(handOf(sameIds, sameIds[0]))}
      />
      <ReadBlock
        rows={draw(reads, linesOf)}
        ask={
          agent?.on && toAsk.length ? { n: toAsk.length, press: () => void during(askAll()) } : null
        }
        noAgent={
          showable && !agent?.on ? (
            <div className="mt-1.75 flex flex-col items-start gap-1.25">
              {agent && <ConnectAgent />}
              {!state.recording && <RecordWay quiet />}
            </div>
          ) : undefined
        }
        busy={busy}
        error={refused.reads}
        onPick={actions.select}
        onRead={(id, on) =>
          void during(attempt(lineOf("item", id), () => actions.markRead([id], on)))
        }
        onNext={() => void during(readOn(readIds[0] ?? "", state, actions))}
        onCode={() => code(handOf(readIds, unread))}
        onComment={() => comment(handOf(readIds, unread))}
      />
    </div>
  );
}
