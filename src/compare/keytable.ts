// The keys of the portal, in one table: which physical key is which action, with which Shift, and
// whether the site forwards it (src/agent/hotkeys.ts) and under which conditions. The portal's own
// listener (`useHotkeys`), the record button (R) and the agent's forwarding read it, so a key
// is added in one place (and the «?» cheat sheet has one list to read).
//
// Keys go by their place (`KeyboardEvent.code`), so they work in any keyboard layout; a
// named key (the arrows) and the backquote's character (a layout where it sits elsewhere) are
// matched by `key`, in the portal only: the site's forwarding goes by place alone.
//
// A leaf: only the key type, so the portal and the agent bundle it alike. The portal's own
// document is the only one that may decide (A accepts); a forwarded key stays a request
// (src/portal/app/compare/keys.ts).
import type { HotKey } from "./protocol.js";
import { isTypingTarget } from "./typing.js";

/** Held for a chord: no press yet. */
export const HELD_KEYS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta"]);

/** What one key pressed in the site is told as; «overview» is two at once (chord.ts). */
export type SiteKey = Exclude<HotKey, "overview">;

/** What a key can mean: a key a frame forwards (`HotKey`), or one only the portal's document has. */
export type KeyId =
  | SiteKey
  | "toggle-mode"
  | "record"
  | "undo-accept"
  | "code"
  | "help"
  | "close"
  | "row-next"
  | "row-prev";

/** The ids of the rows the site forwards (`site`): each is a `HotKey`, each once (inbound.test.ts reads it). */
export const siteKeyIds = (): readonly KeyId[] => ROWS.filter((r) => r.site).map((r) => r.id);

/**
 * The presses of the table, one per row, as the keyboard names them (`KeyboardEvent.code` or `key`, Shift as a prefix): what a
 * test that walks every key of the table presses (src/portal/app/compare/layers.ui.test.ts), so a key added to the table
 * is in its matrix without a line there.
 */
export const tablePresses = (): Array<{ id: KeyId; press: string }> =>
  ROWS.map((r) => ({ id: r.id, press: `${r.shift ? "Shift+" : ""}${r.code ?? r.key ?? ""}` }));

/** What of a keyboard event the table reads (this folder is compiled without the DOM types). */
export interface KeyEventShape {
  code: string;
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  composedPath(): readonly unknown[];
}

/**
 * When the site forwards a key (Ctrl / Cmd never):
 * - `anywhere`: also typed into a field, if Alt is held (the version toggle must not be lost to a form);
 * - `idle`: not while typing, Alt or not;
 * - `plain`: not while typing and without Alt.
 */
type Forwarding = "anywhere" | "idle" | "plain";

interface KeyRow {
  id: KeyId;
  /** The physical key, `KeyboardEvent.code`. */
  code?: string;
  /** `KeyboardEvent.key`: a named key or a character; the portal matches it, the site does not. */
  key?: string;
  /** Shift required (true) or absent (false); undefined — either. */
  shift?: boolean;
  /**
   * Forwarded from the site (only `HotKey` ids); absent — the portal's own. `prevent`: with Alt held, the key is the
   * person's word even in a field — told at once and kept from the page, so it types nothing there. Without Alt a key
   * waits for its keyup (src/agent/hotkeys.ts: whether it typed something tells a field the event's path does not
   * show), so it cannot be kept from the page; outside a field it has nothing to type anyway.
   */
  site?: { when: Forwarding; prevent?: true };
}

const ROWS: readonly KeyRow[] = [
  // The version on top (`), the highlight (H), mirroring (M), the view (S), recording (R).
  { id: "toggle-side", code: "Backquote", key: "`", site: { when: "anywhere", prevent: true } },
  { id: "toggle-highlight", code: "KeyH", site: { when: "idle" } },
  { id: "toggle-mirror", code: "KeyM", site: { when: "idle" } },
  { id: "toggle-mode", code: "KeyS" },
  { id: "record", code: "KeyR" },
  // U takes back the newest accept — the top row of «Just accepted» over «Decide». The portal's
  // own: a key from the site never decides (A / C from there only point), and an undo is a decision.
  { id: "undo-accept", code: "KeyU", shift: false },
  // D the code of the open change of a branch told as reasons (panel/open-change.tsx), the panel folded or not; the portal's own.
  { id: "code", code: "KeyD", shift: false },
  // The sheet of keys: «?» is a character, not a place (by layout Shift+/ or Shift+7).
  { id: "help", key: "?" },
  // The item panel's: L expand / collapse, Shift+L move, A accept, C remark, J / K next / previous.
  { id: "panel", code: "KeyL", shift: false, site: { when: "plain" } },
  { id: "move-panel", code: "KeyL", shift: true, site: { when: "plain" } },
  { id: "accept", code: "KeyA", shift: false, site: { when: "plain" } },
  { id: "remark", code: "KeyC", shift: false, site: { when: "plain" } },
  { id: "next", code: "KeyJ", shift: false, site: { when: "plain" } },
  { id: "prev", code: "KeyK", shift: false, site: { when: "plain" } },
  // Shift+↓ / Shift+↑ walk the rows of an open lens whatever J / K mean (with the lens opening by itself, J / K always
  // walk the items); with no lens open they walk the list. Portal only, so no site forwarding to widen.
  { id: "row-next", key: "ArrowDown", shift: true },
  { id: "row-prev", key: "ArrowUp", shift: true },
  // The arrows walk the list too, in the portal's own document only.
  { id: "next", key: "ArrowDown" },
  { id: "prev", key: "ArrowUp" },
  // Z the lens of the selected item; the folds — B the sidebar, T the toolbar, F the focus.
  // They only move around the screen, so the site forwards them as it does L.
  { id: "lens", code: "KeyZ", shift: false, site: { when: "plain" } },
  { id: "fold-sidebar", code: "KeyB", shift: false, site: { when: "plain" } },
  { id: "fold-toolbar", code: "KeyT", shift: false, site: { when: "plain" } },
  { id: "focus", code: "KeyF", shift: false, site: { when: "plain" } },
  // Esc folds the comment box and closes the lens: they hear it themselves (a dialog's own Esc),
  // the table has it for the sheet «?»; the portal's listener does nothing with it.
  // From the site too: the page's changes all framed, or the site in use, end by it (src/agent/hotkeys.ts keeps it when the page has
  // something of its own to close).
  { id: "close", code: "Escape", key: "Escape", site: { when: "idle" } },
];

/** The keys of the item panel (L, Shift+L, A, C, J, K). */
const PANEL: ReadonlySet<KeyId> = new Set([
  "panel",
  "move-panel",
  "accept",
  "remark",
  "next",
  "prev",
]);

const matches = (r: KeyRow, e: Pick<KeyEventShape, "code" | "key" | "shiftKey">, byChar: boolean) =>
  (r.code === e.code || (byChar && r.key !== undefined && r.key === e.key)) &&
  (r.shift === undefined || r.shift === e.shiftKey);

const CAP_OF_KEY: Readonly<Record<string, string>> = {
  ArrowDown: "↓",
  ArrowUp: "↑",
  Escape: "Esc",
};

/**
 * The caps a person presses for a key, as the sheet «?» shows them: one list per way to press it
 * (J and ↓ are two), each list the caps held together (Shift, L). The sheet reads the table through
 * this, so a key added to the table is never missing from its caps.
 */
export function keyCaps(id: KeyId): string[][] {
  return ROWS.filter((r) => r.id === id).map((r) => {
    const letter = r.code?.startsWith("Key") ? r.code.slice(3) : null;
    const cap = letter ?? CAP_OF_KEY[r.key ?? ""] ?? r.key ?? r.code ?? "";
    return r.shift ? ["Shift", cap] : [cap];
  });
}

/** The first way to press a key, as one cap («A», «Shift+L»): what a button beside its action says. */
export const capOf = (id: KeyId): string => keyCaps(id)[0]?.join("+") ?? "";

/** The item panel's key of a physical key (`KeyboardEvent.code`, so any keyboard layout). */
export function panelKey(code: string, shift: boolean): HotKey | null {
  const row = ROWS.find((r) => PANEL.has(r.id) && r.code === code && r.shift === shift);
  return (row?.id as HotKey | undefined) ?? null;
}

/**
 * The key a person pressed in the portal's own document; null — none of the table's, or it is
 * typed into a field or a popup, or has a modifier (Shift alone is part of the key).
 */
export function portalKey(e: KeyEventShape & { defaultPrevented: boolean }): KeyId | null {
  if (
    e.defaultPrevented ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    isTypingTarget(e.composedPath(), { roles: true })
  )
    return null;
  return ROWS.find((r) => matches(r, e, true))?.id ?? null;
}

/**
 * The key a person pressed in the site that the portal is to hear of: `key` is what to post,
 * `prevent` — the site should not see the key itself (Alt+`), and it goes at once. Null — not forwarded.
 */
export function siteKey(e: KeyEventShape): { key: SiteKey; prevent: boolean } | null {
  const typing = isTypingTarget(e.composedPath(), { roles: false });
  if (e.metaKey || e.ctrlKey || (typing && !e.altKey)) return null;
  const row = ROWS.find((r) => r.site && matches(r, e, false));
  if (!row?.site) return null;
  const { when, prevent } = row.site;
  const free = when === "anywhere" || (!typing && (when === "idle" || !e.altKey));
  return free ? { key: row.id as SiteKey, prevent: prevent === true && e.altKey } : null;
}
