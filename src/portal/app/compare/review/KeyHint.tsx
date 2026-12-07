// «Press A to accept»: the hint that stops the person's mouse click once per branch (key-hint.ts) and stands right at the
// control clicked, with its key — where the hand and the eye are. The action waits: the key, the hint's own button or a
// second click carry it out; «Not now», Esc (when nothing else holds it) or a click elsewhere close it doing nothing.
// `role="note"`, not a dialog: it is no modal layer (shell/layers.ts), so the key it teaches works while it is open.
import { X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { capOf, type KeyId } from "../../../../compare/keytable.js";
import { isTypingTarget } from "../../../../compare/typing.js";
import { KEY_HINT_WORDS as W } from "../../../../text/hint-words.js";
import { toggleShortcuts } from "../../shell/shortcuts-state";
import { escTop } from "../esc-order";
import { closeHint, type Held, runHeld, useHeld } from "../key-hint";

/** The control the hint stops is held now: its outline (the pointer's dashed amber, review/ItemActions.tsx `POINTED`). */
export const useHeldHere = (anchor: string): boolean => useHeld()?.anchor === anchor;

/**
 * The hint of a control that it may stop: `ref` and `data-hint-anchor` go on the control's own element (a row's head — no
 * element added to the list's markup), `hint` anywhere inside it (it draws over the screen). `n` — the row's number for
 * «Open item N».
 */
export function useHintAt<T extends HTMLElement>(anchor: string, n?: ReactNode) {
  const held = useHeld();
  const ref = useRef<T>(null);
  const hint =
    held?.anchor === anchor ? (
      <Hint
        held={held}
        at={ref}
        n={typeof n === "number" || typeof n === "string" ? String(n) : undefined}
      />
    ) : null;
  return { ref, hint, held: held?.anchor === anchor };
}

/** A button the hint may stop, wrapped: the hint stands at it while it holds that button's action. */
export function HintAt({ anchor, children }: { anchor: string; children: ReactNode }) {
  const { ref, hint } = useHintAt<HTMLSpanElement>(anchor);
  return (
    <span ref={ref} data-hint-anchor={anchor} className="inline-flex">
      {children}
      {hint}
    </span>
  );
}

const cap = (key: KeyId, big = false) => (
  <Kbd className={cn(big && "h-7 min-w-7 rounded-md bg-foreground text-ui text-background")}>
    {capOf(key)}
  </Kbd>
);

/** The gap between the control and the hint, and the hint's distance from the window's edge. */
const GAP = 8;

/**
 * Where the hint stands: under its control; with no room below (a card at the panel's foot), on its left; never past the
 * window's edges. Fixed to the window, over the panel's scroll and the comment box.
 */
function usePlace(
  at: React.RefObject<HTMLElement | null>,
  hint: React.RefObject<HTMLElement | null>,
) {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const a = at.current?.getBoundingClientRect();
      const h = hint.current?.getBoundingClientRect();
      if (!a || !h) return;
      const clampTop = (t: number) => Math.max(GAP, Math.min(t, innerHeight - GAP - h.height));
      let left = Math.max(GAP, Math.min(a.left, innerWidth - GAP - h.width));
      let top = a.bottom + GAP;
      if (top + h.height > innerHeight - GAP) {
        // No room below (a card at the panel's foot): beside the control, on its left over the site — not over the card,
        // whose item the person is deciding; over it only when the window has no room on the left either.
        const beside = a.left - GAP - h.width;
        if (beside >= GAP) {
          left = beside;
          top = clampTop(a.top + a.height / 2 - h.height / 2);
        } else top = Math.max(GAP, a.top - GAP - h.height);
      }
      setPlace((p) => (p && p.left === left && p.top === top ? p : { left, top }));
    };
    measure();
    addEventListener("scroll", measure, true);
    addEventListener("resize", measure);
    return () => {
      removeEventListener("scroll", measure, true);
      removeEventListener("resize", measure);
    };
  }, [at, hint]);
  return place;
}

function Hint({
  held,
  at,
  n,
}: {
  held: Held;
  at: React.RefObject<HTMLElement | null>;
  n?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const place = usePlace(at, ref);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc of the comment box, the lens, a file is theirs (esc-order.ts): the hint closes only when nothing else is open.
      if (e.key !== "Escape" || e.defaultPrevented || escTop() !== null) return;
      if (isTypingTarget(e.composedPath(), { roles: true })) return;
      closeHint();
    };
    // A press anywhere but the hint and its control closes it; that press then does what it does.
    const onDown = (e: PointerEvent) => {
      const at = e.target instanceof Element ? e.target : null;
      if (
        at?.closest("[data-key-hint]") ||
        at?.closest(`[data-hint-anchor="${CSS.escape(held.anchor)}"]`)
      )
        return;
      closeHint();
    };
    // A click into a site's frame sends the portal no pointer event — only the window's blur.
    const onBlur = () => closeHint();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [held.anchor]);
  const also = (key: KeyId, words: string) => (
    <span className="inline-flex items-center gap-1">
      {cap(key)}
      {words}
    </span>
  );
  const head =
    held.kind === "row" ? (
      <div className="flex items-center gap-1.5">
        {cap("next", true)}
        {cap("prev", true)}
        <span className="font-medium text-foreground">{W.row}</span>
      </div>
    ) : (
      <div className="flex items-center gap-2.5">
        {cap(held.kind, true)}
        <div>
          <div className="font-medium text-foreground">{W.press[held.kind]}</div>
          <div className="text-meta text-muted-foreground">{W.why}</div>
        </div>
      </div>
    );
  const others: [KeyId, string][] =
    held.kind === "accept"
      ? [
          ["next", W.also.next],
          ["lens", W.also.lens],
        ]
      : held.kind === "lens"
        ? [
            ["accept", W.also.accept],
            ["next", W.also.next],
          ]
        : [];
  const run = held.kind === "row" ? W.run.row(n) : W.run[held.kind];
  return createPortal(
    <section
      ref={ref}
      role="note"
      aria-label={held.kind === "row" ? W.row : W.press[held.kind]}
      data-key-hint={held.kind}
      data-testid="key-hint"
      style={{
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        visibility: place ? undefined : "hidden",
      }}
      className="fixed z-50 w-73 rounded-lg border border-foreground/45 bg-popover p-3 text-ui text-popover-foreground shadow-pick duration-200 animate-in fade-in slide-in-from-top-1"
    >
      {head}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
        {others.map(([k, w]) => (
          <span key={k}>{also(k, w)}</span>
        ))}
        <button
          type="button"
          className="cursor-pointer hover:text-foreground"
          onClick={toggleShortcuts}
        >
          {also("help", W.also.help)}
        </button>
      </div>
      <div className="mt-2.5 flex items-center justify-between">
        <button
          type="button"
          data-hint-run
          className="h-6 cursor-pointer rounded-md bg-foreground px-2.5 text-ui font-medium text-background"
          onClick={runHeld}
        >
          {run}
        </button>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1 text-meta text-muted-foreground hover:text-foreground"
          onClick={closeHint}
        >
          {W.notNow}
          <X className="size-3" aria-hidden />
        </button>
      </div>
    </section>,
    document.body,
  );
}
