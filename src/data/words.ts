// The words of the data analysis that need a root to be said: a stretch of the way in a few words, and a value as
// short text. What an element on screen is called is labels.ts; the words that need neither are
// in src/text/data-words.ts.
import {
  ABSENT,
  ASKED_AGAIN,
  againOnly,
  cutRowsWord,
  FOLLOWS_ROOT,
  NOISE,
  pairText,
  ROLE_WORD,
  SENTENCE,
} from "../text/data-words.js";
import type { DataRoot, Json, Leg, ValuePair } from "./types.js";

/** A stretch not seen, in a word: the request «not seen», an answer with a body «not read». */
const unseenWord = (leg: Leg, facts: ValuePair[]) =>
  leg === "response" && facts.length ? "not read" : "not seen";

/**
 * A stretch in a few words, for the strip's cell: «same ✓», «+ status ✕», «Effect: 4». A server
 * response whose list was cut says what was compared — instead of «not read», after anything else.
 */
export function legCell(root: DataRoot, leg: Leg): string {
  const rows = root.path[leg].cutRows;
  if (!rows) return cellOf(root, leg);
  const said = cutRowsWord(rows);
  return root.path[leg].state === "unknown" ? said : `${cellOf(root, leg)} · ${said}`;
}

function cellOf(root: DataRoot, leg: Leg): string {
  const { state, facts } = root.path[leg];
  if (state === "same") return "same ✓";
  if (state === "varies") return NOISE.varies(root.request?.field ?? facts[0]?.what ?? "response");
  const f = facts[0];
  // Not known to have broken here: the screen's numbers as seen, the stretches before unseen.
  if (state === "unknown") {
    return leg === "screen"
      ? f
        ? `${f.base} → ${f.branch}`
        : "different"
      : unseenWord(leg, facts);
  }
  if (state === "follows") {
    if (leg === "response") return "different — expected";
    // The element that shows it is an item of its own (the branch changed its words too), no Effect here: what it says.
    if (leg === "screen" && !root.echo.length && f) return `${f.base} → ${f.branch}`;
    if (leg === "screen") return `${ROLE_WORD.echo}: ${root.echo.length}`;
    return "follows";
  }
  if (leg === "screen") return f ? `${f.base} → ${f.branch} ✕` : "✕";
  if (leg === "response") return `${root.request?.field ?? f?.what ?? "response"} ✕`;
  if (!f) return "✕";
  // Asked again in one version only — which one, not the request's whole name.
  if (f.base === ASKED_AGAIN || f.branch === ASKED_AGAIN)
    return `${againOnly(f.base === ASKED_AGAIN ? "base" : "branch")} ✕`;
  return f.base === ABSENT ? `+ ${f.what} ✕` : `${f.what}: ${f.base} → ${f.branch} ✕`;
}

/** A stretch in full, for the package: «same», «diverged: …», «following the Root cause: …». */
export function legLine(root: DataRoot, leg: Leg): string {
  const { state, facts, cutRows } = root.path[leg];
  if (state === "same") return "same";
  const said = [...facts.map(pairText), ...(cutRows ? [cutRowsWord(cutRows)] : [])].join("; ");
  if (state === "varies") return `${SENTENCE.noise}${said ? `: ${said}` : ""}`;
  if (state === "unknown") {
    const word = leg === "screen" ? "diverged, where it broke — unknown" : unseenWord(leg, facts);
    return `${word}${said ? `: ${said}` : ""}`;
  }
  return `${state === "differs" ? "diverged" : FOLLOWS_ROOT}${said ? `: ${said}` : ""}`;
}

/** A value of an answer or props as a short text; a timestamp as its date. */
export const shortValue = (v: Json): string => {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
  return typeof v === "string" ? v : JSON.stringify(v);
};
