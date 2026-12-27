// The fence of the person's real Google Sheets, what both ends of it name: the page (src/agent/sheets-fence.ts), the proxy
// that refuses what the page held (src/proxy/index.ts) and the review's screen, which says so. A leaf.

/** Path the proxy refuses a held request at. */
export const SHEETS_HELD_PATH = "/__twinfork/sheets-held";
/** Path of the fence's own script, for a page whose code runs before the agent. */
export const SHEETS_FENCE_PATH = "/__twinfork/sheets-fence.js";

/** What was held: a write to a table, a call of an Apps Script, an answer sent to a Google Form. */
export type SheetsHeld = "table" | "script" | "form";
