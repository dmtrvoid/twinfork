// Lines of code taken by a press on a number, or by a drag from it over the next ones: what is chosen while the pointer is down,
// and what was when it is let go. The drag keeps to the column it began in and to changed lines in a row (`pickedLines`).
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { pickedLines } from "../../../review/change-code.js";
import type { CodeLine } from "../../../review/code.js";
import type { LinesAt } from "../../../review/types.js";
import type { LineHands } from "./code-hunk";

/**
 * `chosen` — the lines a comment is being written about; `onPick` — null: nothing takes them, the numbers are plain (no `hands`).
 * `now` — the lines to draw as chosen: those under the drag while it goes on.
 */
export function useLinePick(
  chosen: LinesAt | null,
  onPick: ((at: LinesAt) => void) | null,
): { now: LinesAt | null; hands?: LineHands } {
  const [drag, setDrag] = useState<LinesAt | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const hands = useMemo((): LineHands | undefined => {
    if (!onPick) return undefined;
    const down = (
      file: string,
      hunk: readonly CodeLine[],
      side: LinesAt["side"],
      n: number,
      e: PointerEvent,
    ) => {
      if (e.button !== 0) return;
      // The words of the code are not selected by the way, and the box the lines are for keeps the focus.
      e.preventDefault();
      const x = e.clientX;
      let at: LinesAt = { file, side, from: n, to: n };
      let last = n;
      setDrag(at);
      const move = (m: globalThis.PointerEvent) => {
        const over = document.elementFromPoint(x, m.clientY)?.closest<HTMLElement>("[data-line]");
        const [of, line] = over?.dataset.line?.split(":") ?? [];
        // A number of another file, or of another run, ends where this one does.
        if (of !== side || Number(line) === last) return;
        last = Number(line);
        const { from, to } = pickedLines(hunk, side, n, last);
        if (from === at.from && to === at.to) return;
        at = { file, side, from, to };
        setDrag(at);
      };
      const end = (done: boolean) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        stop.current = null;
        setDrag(null);
        if (done) onPick(at);
      };
      const up = () => end(true);
      const cancel = () => end(false);
      stop.current?.();
      stop.current = cancel;
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
    };
    return { down, press: (file, side, n) => onPick({ file, side, from: n, to: n }) };
  }, [onPick]);
  return { now: hands ? (drag ?? chosen) : null, hands };
}
