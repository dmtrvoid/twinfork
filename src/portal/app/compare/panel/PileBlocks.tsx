// The two blocks under the cards: «Nothing differs» — one accept for all its rows — and «Cannot be shown» — rows to read, with a mark
// each and no accept. They only draw: what stands in them comes from the readiness (src/review/piles.ts).
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { capOf, type KeyId } from "../../../../compare/keytable.js";
import { CHANGE_WORDS } from "../../../../text/change-words.js";
import { READ, SAME } from "../../../../text/pile-words.js";
import { MARK_PRESS } from "../../../../text/review-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../../text/unavailable-words.js";
import { decides } from "../fresh-press";
import { useCanAccept, useCanDecide } from "../model";
import { POINTED, usePointed } from "../review/pointed";
import { type BlockLine, readButton, type ToTake, taking } from "./pile-lines";
import { CARD } from "./RowParts";

export { type BlockLine, readLines, sameLines } from "./pile-lines";

export interface BlockRow {
  id: string;
  n: number;
  name: ReactNode;
  current: boolean;
  lines: BlockLine[];
  /** Thread and comment box of the row in hand. */
  below?: ReactNode;
}

/** Both blocks: the row in hand, else the first, is what the code and the comment are of. */
interface BlockProps {
  busy: boolean;
  error: string | null;
  /** D opens the code of the row in hand: the rows are changes the agent told. */
  codeKey?: boolean;
  onPick(id: string): void;
  onCode(): void;
  onComment(): void;
}

export function SameBlock(
  p: BlockProps & { rows: Array<BlockRow & ToTake>; onAccept(on: boolean): void },
): ReactNode {
  const n = p.rows.length;
  const take = taking(p.rows).length;
  /** Nothing is left to it: the button takes the accept back. */
  const accepted = !take && p.rows.some((r) => r.accepted);
  const inHand = p.rows.find((r) => r.current)?.id;
  const pointed = usePointed("accept", inHand);
  // On an older commit nothing decides; while neither version answers nothing is accepted.
  const can = useCanDecide();
  const accepts = useCanAccept();
  const paused = !accepted && !accepts;
  if (!n) return null;
  return (
    <Block pile="same" title={SAME.title(n)} note={SAME.note(accepted ? n : take)} error={p.error}>
      <Rows rows={p.rows} onPick={p.onPick} />
      <Buttons {...p} inHand={inHand}>
        {/* A comment on each of them is with the agent: there is nothing to accept, nor to take back. */}
        {can && (take > 0 || accepted) && (
          <Button
            size="22"
            variant={accepted ? "soft" : "pri"}
            disabled={p.busy || paused}
            title={paused ? PAUSED_ACCEPT_HINT : undefined}
            className={cn(pointed && POINTED)}
            data-pointed={pointed || undefined}
            data-decision="accept-same"
            aria-keyshortcuts={!accepted && inHand !== undefined ? capOf("accept") : undefined}
            {...decides(
              `${accepted ? "unaccept" : "accept"}:same:${p.rows.map((r) => r.id).join(" ")}`,
            )}
            onClick={() => p.onAccept(!accepted)}
          >
            {accepted ? MARK_PRESS.undo : SAME.accept(take)}
            {!accepted && <KeyOf inHand={inHand} />}
          </Button>
        )}
      </Buttons>
    </Block>
  );
}

export function ReadBlock(
  p: BlockProps & {
    rows: Array<BlockRow & { read: boolean }>;
    /** The one ask for all the rows nobody has asked about; null — nothing to ask, or no agent. */
    ask: { n: number; press(): void } | null;
    /** No agent on the branch: how to connect one, and the person's own recording. */
    noAgent?: ReactNode;
    onRead(id: string, on: boolean): void;
    /** The block's main button (and A): the first unread in hand, else this one read and the next in hand. */
    onNext(): void;
  },
): ReactNode {
  const n = p.rows.length;
  const inHand = p.rows.find((r) => r.current)?.id;
  const pointed = usePointed("accept", inHand);
  const can = useCanDecide();
  if (!n) return null;
  const next = readButton(p.rows, inHand ?? null);
  return (
    <Block pile="read" title={READ.title(n)} note={READ.note(n)} error={p.error}>
      <Rows
        rows={p.rows}
        onPick={p.onPick}
        mark={(r) => (
          <button
            type="button"
            aria-label={READ.mark(typeof r.name === "string" ? r.name : `${r.n}`, r.read)}
            data-testid={`read-mark:${r.id}`}
            disabled={p.busy || !can}
            className={cn(
              "mt-0.75 size-3 shrink-0 cursor-pointer rounded-full border border-muted-foreground",
              r.read && "bg-muted-foreground",
            )}
            onClick={() => p.onRead(r.id, !r.read)}
          />
        )}
      />
      {p.noAgent}
      <Buttons {...p} inHand={inHand}>
        {can && p.ask && (
          <Button
            size="22"
            variant="pri"
            disabled={p.busy}
            data-testid="ask-proof"
            data-decision="remark"
            {...decides(`ask:${p.ask.n}`)}
            onClick={p.ask.press}
          >
            {READ.ask(p.ask.n)}
          </Button>
        )}
        {can && next !== null && (
          <Button
            size="22"
            variant={p.ask ? "soft" : "pri"}
            disabled={p.busy}
            className={cn(pointed && POINTED)}
            data-pointed={pointed || undefined}
            data-testid="read-next"
            aria-keyshortcuts={inHand === undefined ? undefined : capOf("accept")}
            {...decides(`read:${inHand ?? ""}`)}
            onClick={p.onNext}
          >
            {next}
            <KeyOf inHand={inHand} />
          </Button>
        )}
      </Buttons>
    </Block>
  );
}

/** The key is this button's while a row of the block is in hand. */
const KeyOf = ({ of = "accept", inHand }: { of?: KeyId; inHand: string | undefined }) =>
  inHand === undefined ? null : (
    <Kbd variant="quiet" aria-hidden>
      {capOf(of)}
    </Kbd>
  );

/** The accept or the reading first; the code and a comment — of the row in hand, else of the first: a key is theirs with one in hand. */
function Buttons(
  p: Pick<BlockProps, "codeKey" | "onCode" | "onComment"> & {
    inHand: string | undefined;
    children: ReactNode;
  },
) {
  const pointed = usePointed("remark", p.inHand);
  const can = useCanDecide();
  return (
    <div className="mt-1.75 flex flex-wrap gap-1.25">
      {p.children}
      <Button
        size="22"
        variant="soft"
        data-pile-code
        aria-keyshortcuts={p.codeKey && p.inHand !== undefined ? capOf("code") : undefined}
        onClick={p.onCode}
      >
        {CHANGE_WORDS.code}
        {p.codeKey && <KeyOf of="code" inHand={p.inHand} />}
      </Button>
      {can && (
        <Button
          size="22"
          variant="soft"
          className={cn(pointed && POINTED)}
          data-pointed={pointed || undefined}
          data-decision="remark"
          data-pile-comment
          aria-keyshortcuts={p.inHand === undefined ? undefined : capOf("remark")}
          {...decides(`remark:${p.inHand ?? ""}`)}
          onClick={p.onComment}
        >
          ✎ Comment
          <KeyOf of="remark" inHand={p.inHand} />
        </Button>
      )}
    </div>
  );
}

function Block({
  pile,
  title,
  note,
  error,
  children,
}: {
  pile: "same" | "read";
  title: string;
  note: string;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} data-pile={pile} className={CARD}>
      <h3 className="m-0 text-item font-medium">{title}</h3>
      <p className="m-0 mt-px text-meta text-muted-foreground">{note}</p>
      {children}
      {error && (
        <p role="alert" className="m-0 mt-1.75 text-meta text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

const TONE = {
  quiet: "text-muted-foreground",
  warn: "text-kind-changed-ink",
  said: "text-muted-foreground italic",
} as const;

/** What says a row is there, a line each: in the block, and on the card of a row drawn apart from it. */
export const BlockLines = ({ lines }: { lines: readonly BlockLine[] }) =>
  lines.map(({ text, tone = "quiet" }) => (
    <span key={text} className={cn("mt-px block text-meta", TONE[tone])}>
      {text}
    </span>
  ));

function Rows<R extends BlockRow & { read?: boolean }>({
  rows,
  onPick,
  mark,
}: {
  rows: readonly R[];
  onPick(id: string): void;
  mark?(row: R): ReactNode;
}) {
  return (
    <ul className="m-0 mt-1.75 list-none p-0">
      {rows.map((r) => (
        <li
          key={r.id}
          data-pile-row={r.id}
          data-current={r.current || undefined}
          data-read={r.read || undefined}
          className={cn(
            "border-t border-border py-1.25",
            r.current && "-mx-1 rounded-sm bg-muted px-1",
          )}
        >
          <div className="flex items-start gap-1.75">
            {mark?.(r)}
            <button
              type="button"
              data-row-title
              aria-current={r.current || undefined}
              className="min-w-0 flex-1 cursor-pointer text-left"
              onClick={() => onPick(r.id)}
            >
              <span className="block text-item font-medium">
                {r.n} · {r.name}
              </span>
              <BlockLines lines={r.lines} />
            </button>
          </div>
          {r.below}
        </li>
      ))}
    </ul>
  );
}
