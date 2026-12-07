// The shell's keys (folds.ts): B the sidebar, T the toolbar, F the focus, and «?» the sheet of keys. The folds'
// keys are heard wherever the workspace is drawn — an empty canvas, a status in the canvas, the compare screen, the
// agent's window — by one listener of the portal's own document (`useShellKeys`, mounted by the workspace,
// shell/Workspace.tsx): the narrow pages without a workspace have nothing to fold. «?» is heard wherever the sheet is
// mounted — the sheet is the app's, on every screen — by its own listener (`useHelpKey`, mounted by the sheet,
// shell/Shortcuts.tsx). The compare screen's listener leaves both alone (keys.ts `pressKey`): one key, one listener.
// A fold key a site's frame forwards comes through the compare screen (keys.ts `navigate`) and lands in `foldKey` too,
// with that screen's panel.
//
// F folds the review panel when a screen has one: the screen hands its panel in while it is up
// (`useFoldPanel`); without it F folds the parts alone.
import { useEffect } from "react";
import type { KeyId } from "../../../compare/keytable.js";
import { folds, type PanelLink } from "./folds";
import { heardKey } from "./layers";
import { toggleShortcuts } from "./shortcuts-state";

/** The keys that fold: what `foldKey` carries out. */
export const isFoldKey = (key: KeyId): boolean =>
  key === "fold-sidebar" || key === "fold-toolbar" || key === "focus";

/** The keys the shell's listeners own: the folds' and «?». The compare screen's listener leaves them to them. */
export const isShellKey = (key: KeyId): boolean => isFoldKey(key) || key === "help";

/** Carry out a fold key; false — not one of them. `panel` — the screen's review panel, for F. */
export function foldKey(key: KeyId, panel?: PanelLink): boolean {
  switch (key) {
    case "fold-sidebar":
      folds.toggle("sidebar");
      return true;
    case "fold-toolbar":
      folds.toggle("toolbar");
      return true;
    case "focus":
      folds.focus(panel);
      return true;
    default:
      return false;
  }
}

/** Carry out «?»: the sheet of keys opens, or closes when it is open; false — not that key. */
export function helpKey(key: KeyId): boolean {
  if (key !== "help") return false;
  toggleShortcuts();
  return true;
}

/** The review panel of the screen that is up, as it is now; null — no screen has one. */
let panelNow: (() => PanelLink) | null = null;

/** A screen with a review panel hands it in for F while it is up; `link` reads the panel as it is now. */
export function useFoldPanel(link: () => PanelLink) {
  useEffect(() => {
    panelNow = link;
    return () => {
      if (panelNow === link) panelNow = null;
    };
  }, [link]);
}

/** A listener of the portal's own document for the keys `carry` carries out (true — it was one of them). */
function useKeyListener(carry: (key: KeyId) => boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = heardKey(e);
      if (key && carry(key)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [carry]);
}

const carryFolds = (key: KeyId) => foldKey(key, panelNow?.());

/** The folds' keys (B, T, F), heard wherever the workspace is drawn — there is something to fold. */
export function useShellKeys() {
  useKeyListener(carryFolds);
}

/** «?», heard wherever the sheet of keys is mounted (Shortcuts.tsx): every screen, narrow pages without a workspace too. */
export function useHelpKey() {
  useKeyListener(helpKey);
}
