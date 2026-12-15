// Esc, or a click in a site, puts away what stands over the canvas — the plate «Nothing changed on this page», the agent's
// scenario walked on opening. Esc only when nothing opened later is on top (the comment box, a lens: they hold Esc first)
// and not typed in a field. A frame's pointer events never reach the portal: a click in a site is heard as its window's
// blur with a frame focused.
import { useEffect } from "react";
import { isTypingTarget } from "../../../compare/typing.js";
import { escTop } from "./esc-order";

export function useEscOrSiteClick(active: boolean, dismiss: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || escTop() !== null) return;
      if (isTypingTarget(e.composedPath(), { roles: true })) return;
      e.preventDefault();
      dismiss();
    };
    const onBlur = () =>
      setTimeout(() => {
        if (document.activeElement?.tagName === "IFRAME") dismiss();
      }, 0);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [active, dismiss]);
}
