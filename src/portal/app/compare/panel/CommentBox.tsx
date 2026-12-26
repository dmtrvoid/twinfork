// The box of a comment on a change, or on a part of one: the same in the card, in a row of its parts and under the lens. While
// it is empty two ready words stand under it: a press writes them in, and the person may add their own. It may be about lines of
// the change (pressed in the code under the site) or about a decision of the agent (pressed in the card): that is named in the
// box, and ✕ makes it of the whole change again.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { NoteLines } from "../../../../review/types.js";
import {
  COMMENT_WORDS,
  keepsReady,
  linesName,
  READY_WORDS,
  type ReadyWord,
} from "../../../../text/comment-words.js";

/** What the person said; `ready` — the word pressed, while it is still there. */
export interface SaidText {
  text: string;
  ready: ReadyWord | null;
}
export type Send = (said: SaidText) => Promise<boolean>;

/** What is typed and not saved, kept while the box goes from the lens to the card and back. */
export type Draft = { current: SaidText };
export const NOTHING_TYPED: SaidText = { text: "", ready: null };

/** What of the change, or of the part, a comment is about, when it is not the whole of it. */
export type About = { lines: NoteLines } | { decision: string };
export const linesIn = (a: About | null): NoteLines | null => (a && "lines" in a ? a.lines : null);
export const decisionIn = (a: About | null): string | null =>
  a && "decision" in a ? a.decision : null;

const WORDS = Object.keys(READY_WORDS) as ReadyWord[];

export function CommentBox({
  label,
  about = null,
  onWhole,
  draft,
  onSend,
  onDone,
}: {
  label: string;
  /** null — the whole change (or part). */
  about?: About | null;
  onWhole?: () => void;
  draft?: Draft;
  /** false — it was refused: the box stays with its words. */
  onSend: Send;
  onDone: () => void;
}) {
  const [said, setSaid] = useState<SaidText>(draft?.current ?? NOTHING_TYPED);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const write = (next: SaidText) => {
    if (draft) draft.current = next;
    setSaid(next);
  };
  const type = (text: string) =>
    write({ text, ready: said.ready && keepsReady(said.ready, text) ? said.ready : null });
  // It opens to be written in; lines or a decision pressed with it already open — the person goes on writing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each choice of them
  useEffect(() => box.current?.focus(), [about]);
  const press = (ready: ReadyWord) => {
    // What is typed next is the person's own, a sentence of its own.
    write({ text: `${READY_WORDS[ready]}${ready === "take" ? "." : ""} `, ready });
    box.current?.focus();
  };
  const close = () => {
    if (draft) draft.current = NOTHING_TYPED;
    onDone();
  };
  const send = async () => {
    if (!said.text.trim() || busy) return;
    setBusy(true);
    try {
      if (await onSend({ ...said, text: said.text.trim() })) close();
    } finally {
      setBusy(false);
    }
  };
  const lines = linesIn(about);
  const decision = decisionIn(about);
  return (
    <div data-comment-box className="mt-1.5">
      <div className="rounded-md bg-sunk px-2 py-1.25 ring-1 ring-muted-foreground ring-inset">
        {about && (
          <span
            data-comment-lines={lines ? "" : undefined}
            data-comment-decision={lines ? undefined : ""}
            className={cn(
              "mb-1 inline-flex max-w-full items-center gap-1 rounded bg-muted pl-1.75 text-caption",
              lines && "font-mono",
            )}
          >
            {lines ? (
              <span className="truncate" title={lines.file}>
                {linesName(lines.file, lines)}
              </span>
            ) : (
              <span className="line-clamp-2 py-0.5" title={decision ?? undefined}>
                {decision}
              </span>
            )}
            <button
              type="button"
              aria-label={COMMENT_WORDS.dropLines}
              title={COMMENT_WORDS.dropLines}
              onClick={onWhole}
              className="grid size-5 shrink-0 cursor-pointer place-items-center text-muted-foreground hover:text-foreground"
            >
              ✕
            </button>
          </span>
        )}
        <textarea
          ref={box}
          data-reason-comment
          aria-label={label}
          // Back from the lens with words in it: the caret stands after them.
          onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
          rows={2}
          value={said.text}
          disabled={busy}
          placeholder={COMMENT_WORDS.placeholder}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") close();
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          className="block field-sizing-content max-h-40 min-h-9 w-full resize-none bg-transparent text-meta text-foreground outline-none"
        />
      </div>
      {!said.text && (
        <div data-ready-words className="mt-1.25 flex gap-1.25">
          {WORDS.map((w) => (
            <button
              key={w}
              type="button"
              data-ready-word={w}
              onClick={() => press(w)}
              className="h-6 cursor-pointer rounded-full px-2.5 text-meta ring-1 ring-border ring-inset hover:bg-muted"
            >
              {READY_WORDS[w]}
            </button>
          ))}
        </div>
      )}
      <div className="mt-1 text-caption text-muted-foreground">{COMMENT_WORDS.hint}</div>
    </div>
  );
}
