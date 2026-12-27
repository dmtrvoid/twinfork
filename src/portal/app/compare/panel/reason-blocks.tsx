// The two blocks under the cards of a branch told as reasons (PileBlocks.tsx): which changes are rows of them, and what their buttons
// and the keys do on such a row — one accept for «Nothing differs», a mark «read» on what cannot be shown, one ask to the agent.
// The rest of the open change is open-change.tsx.
import { type ComponentProps, type ReactNode, useMemo, useState } from "react";
import { allKeys } from "../../../../reasons/key.js";
import type { Reason, ReasonsFile } from "../../../../reasons/types.js";
import type { Readiness, ReadRow, SameRow, SayInput } from "../../../../review/types.js";
import { BRANCH_UID } from "../../../../review/uid.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { canDecide, useCompare } from "../model";
import { RecordWay } from "../review/MainButton";
import { attempt, lineOf } from "../review/refusal";
import { ConnectAgent } from "./EditWhere";
import {
  type BlockLine,
  type BlockRow,
  type ReadBlock,
  readLines,
  type SameBlock,
  sameLines,
} from "./PileBlocks";
import { taking } from "./pile-lines";

export interface BlockRows {
  /** By the change's index, in the block's order. */
  same: ReadonlyMap<number, SameRow>;
  reads: ReadonlyMap<number, ReadRow>;
  isRead(row: ReadRow): boolean;
  markRead(i: number, on: boolean): void;
}

/** What is no card: which changes are rows of the blocks is the review's word; a mark just pressed counts before its answer. */
export function useBlockRows(
  file: ReasonsFile | null,
  keyOf: (r: Reason) => string,
  readiness: Pick<Readiness, "same" | "reads"> | undefined,
): BlockRows {
  const { actions } = useCompare();
  /** Pressed and not answered yet, by key. */
  const [marking, setMarking] = useState<ReadonlyMap<string, boolean>>(new Map());
  const { same, reads } = readiness ?? {};
  const rows = useMemo(() => {
    const at = new Map((file?.reasons ?? []).map((r, i) => [keyOf(r), i]));
    const placed = <R extends { id: string }>(of: readonly R[] | undefined) =>
      new Map(
        (of ?? []).flatMap((row) => {
          const i = at.get(row.id);
          return i === undefined ? [] : [[i, row] as const];
        }),
      );
    return { same: placed(same), reads: placed(reads) };
  }, [file, keyOf, same, reads]);
  return {
    ...rows,
    isRead: (row) => marking.get(row.id) ?? row.read,
    markRead: (i, on) => {
      const row = rows.reads.get(i);
      if (!row) return;
      setMarking((was) => new Map([...was, [row.id, on]]));
      void attempt(lineOf("change", row.id), () => actions.markRead([row.id], on)).then(() =>
        setMarking((was) => new Map([...was].filter(([id]) => id !== row.id))),
      );
    },
  };
}

/** What the blocks take of the open change (open-change.tsx), as it is in this render. */
export interface OpenNow {
  file: ReasonsFile | null;
  /** The change in hand, by its index. */
  focus: number | null;
  setFocus(i: number): void;
  /** The next change still to decide after `i`. */
  openNext(i: number, taken: ReadonlySet<string>, said: ReadonlySet<string>): void;
  accepted: ReadonlySet<string>;
  /** The keys with a comment the agent has the next word on. */
  commented: ReadonlySet<string>;
  /** Accepted or taken back, and not answered yet. */
  pressed: { has(key: string): boolean };
  /** A comment is on its way. */
  busy: boolean;
  /** What the review refused of the change in hand. */
  error: string | null;
  decide(r: Reason, keys: readonly string[], on: boolean, say: () => Promise<void>): void;
  say(id: string, input: SayInput): Promise<boolean>;
  toggleCode(): void;
  openCodeOf(r: Reason): void;
  /** The comment's box of change `i` opened, or closed. */
  toggleComment(i: number): void;
  /** What was said on change `i`, in a word. */
  saidOn(r: Reason, i: number): string | undefined;
  /** Under the row in hand: what the agent settled, the thread, the comment's box. */
  below(r: Reason, i: number): ReactNode;
}

export interface ReasonBlocks {
  /** Null — the branch has none. */
  same: ComponentProps<typeof SameBlock> | null;
  reads: ComponentProps<typeof ReadBlock> | null;
  /** «Accept» of «Nothing differs», or its taking back. */
  acceptBlock(on: boolean): void;
  /** The main button of what is to be read: the first unread in hand; else the one in hand is read, and the next one is. */
  readOn(): void;
}

export function useReasonBlocks(blocks: BlockRows, now: OpenNow): ReasonBlocks {
  const { state, actions } = useCompare();
  const { same, reads, isRead, markRead } = blocks;
  const { file, focus, setFocus, accepted, commented } = now;
  const decides = canDecide(state);

  const sameRows = [...same].map(([i, row]) => ({
    ...row,
    i,
    accepted: accepted.has(row.id),
    waits: commented.has(row.id),
  }));
  const acceptBlock = (on: boolean) => {
    if (!file) return;
    const rows = on ? taking(sameRows) : sameRows;
    const [first] = rows;
    const r = first && file.reasons[first.i];
    // The person's comment on each of them is with the agent: the next one is theirs.
    if (!r) return now.openNext(Math.max(...same.keys()), accepted, commented);
    const ids = rows.map((row) => row.id);
    const keys = rows.flatMap(({ i }) => {
      const of = file.reasons[i];
      return of ? allKeys(of, file.fragments) : [];
    });
    now.decide(r, keys, on, () => actions.acceptSame(ids, on));
    if (on) now.openNext(Math.max(...same.keys()), new Set([...accepted, ...keys]), commented);
    else setFocus(first.i);
  };

  const readOn = () => {
    const row = focus === null ? undefined : reads.get(focus);
    const from = row && focus !== null ? focus : -1;
    const just = row && !isRead(row) ? row.id : null;
    if (just) markRead(from, true);
    const order = [...reads.keys()];
    const at = order.indexOf(from) + 1;
    const next = [...order.slice(at), ...order.slice(0, at)].find((k) => {
      const of = reads.get(k);
      return !!of && of.id !== just && !isRead(of);
    });
    if (next !== undefined) setFocus(next);
    else now.openNext(from, new Set([...accepted, ...(just ? [just] : [])]), commented);
  };

  /** Rows the agent gave no steps to and no word why, and nobody has asked it about. */
  const toAsk = [...reads].filter(
    ([, row]) => row.why.is !== "cannot" && !row.asked && !isRead(row) && !commented.has(row.id),
  );
  /** One ask for all of them: a remark to each, so that each has an answer of its own. */
  const askProof = async () => {
    for (const [i, row] of toAsk) {
      const sent = await now.say(BRANCH_UID, {
        type: "remark",
        text: LADDER_WORDS.askShowNote,
        reason: row.id,
        change: { name: file?.reasons[i]?.name ?? row.name },
        fix: true,
        ask: "proof",
      });
      if (!sent) return;
    }
  };

  /** What a button of a block is of: the row in hand; none is — its first, taken in hand. */
  const onRow = (block: ReadonlyMap<number, unknown>, then: (i: number) => void) => {
    const i = focus !== null && block.has(focus) ? focus : [...block.keys()][0];
    if (i === undefined) return;
    if (i !== focus) setFocus(i);
    then(i);
  };
  const codeOfRow = (i: number) => {
    const r = file?.reasons[i];
    if (i === focus) now.toggleCode();
    else if (r) now.openCodeOf(r);
  };
  /** What both blocks have alike. */
  const common = (block: ReadonlyMap<number, { id: string }>) => ({
    codeKey: true,
    error: focus !== null && block.has(focus) ? now.error : null,
    onPick: (id: string) => {
      const i = [...block].find(([, row]) => row.id === id)?.[0];
      if (i !== undefined) setFocus(i);
    },
    onCode: () => onRow(block, codeOfRow),
    onComment: () => onRow(block, now.toggleComment),
  });
  const rowOf = (i: number, id: string, lines: BlockLine[]): BlockRow => {
    const r = file?.reasons[i];
    const inHand = focus === i;
    const said = r && now.saidOn(r, i);
    return {
      id,
      n: i + 1,
      name: r?.name ?? "",
      current: inHand,
      lines: said && !inHand ? [...lines, { text: said }] : lines,
      ...(r && inHand ? { below: now.below(r, i) } : {}),
    };
  };
  const { agent } = state;
  return {
    acceptBlock,
    readOn,
    same: same.size
      ? {
          ...common(same),
          rows: sameRows.map((row) => ({ ...row, ...rowOf(row.i, row.id, sameLines(row)) })),
          busy: sameRows.some((row) => now.pressed.has(row.id)),
          onAccept: acceptBlock,
        }
      : null,
    reads: reads.size
      ? {
          ...common(reads),
          rows: [...reads].map(([i, row]) => {
            const what = file?.reasons[i]?.what;
            return {
              ...rowOf(i, row.id, [
                ...readLines(row, Date.now()),
                // Nobody said why: what it is, in the agent's words, is all there is to read beside its code.
                ...(row.why.is === "cannot" || !what
                  ? []
                  : [{ text: what, tone: "said" as const }]),
              ]),
              read: isRead(row),
            };
          }),
          ask:
            decides && agent?.on && toAsk.length
              ? { n: toAsk.length, press: () => void askProof() }
              : null,
          noAgent:
            agent && !agent.on && toAsk.length ? (
              <div className="mt-1 flex flex-col items-start gap-1.5">
                <ConnectAgent />
                {!state.recording && <RecordWay />}
              </div>
            ) : undefined,
          busy: now.busy,
          onRead: (id, on) => {
            const i = [...reads].find(([, row]) => row.id === id)?.[0];
            if (i !== undefined) markRead(i, on);
          },
          onNext: readOn,
        }
      : null,
  };
}
