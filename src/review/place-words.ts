// Where a file's edit stands, in one line of the screen —
// «line 17 · in save() — a click or a form may run it: try it». What the code says, not what ran. A leaf (types and the one
// writing-method rule of http-shape), so the panel, `feedback.md` and the chapters read one sentence.
import { isWritingMethod } from "../http-shape/pairing.js";
import type { EditAt } from "./types.js";

/** «if (onlyInStock)» as the screen quotes it. */
const quoted = (text: string) => `“${text}”`;

/**
 * The line of a place, or null — nothing to say (a place the parse could not tell is no place: «not known» says nothing).
 * `page` — the page the file is on, for an edit that runs as it opens («/schedule»); null — «the page».
 */
export function placeWords(at: EditAt, page: string | null): string | null {
  const body = bodyOf(at, page);
  return body ? `line ${at.line} · ${body}` : null;
}

function bodyOf(at: EditAt, page: string | null): string | null {
  const w = at.where;
  const opens = `runs as ${page ?? "the page"} opens — with one set of values`;
  if (w.kind === "unknown") return null;
  // A server's route that writes: its handler runs only when something sends it.
  if (w.kind === "route" && w.method.split("/").every(isWritingMethod))
    return (
      `${w.method.toUpperCase()} ${w.path ?? ""}`.trim() +
      ` — its handler runs after an action: send the form in both, or look and accept`
    );
  if (w.kind === "handler")
    return `in ${at.fn ? `${at.fn}()` : `its ${w.event} handler`} — a click or a form may run it: try it`;
  if (w.kind === "action")
    return `in the server action${w.name ? ` ${w.name}()` : ""} — a form runs it: try it`;
  if (w.kind === "timer") return `in ${w.of}() — runs after a delay: try it`;
  if (w.kind === "inner")
    return `in a function given to ${w.of ? `${w.of}()` : "other code"} — when it runs is not told: try it`;
  if (at.under) return `under ${quoted(at.under.text)} — may not have run: try it`;
  if (at.test)
    return `in the condition ${quoted(at.test.text)} — its other outcome was not tried: try it`;
  if (at.exit !== null && w.kind === "route")
    return `after ${quoted(at.exit)} returns early — may not have run: try it`;
  if (w.kind === "route")
    return `runs as ${`${w.method.toUpperCase()} ${w.path ?? ""}`.trim()} answers — with one set of values`;
  return opens;
}
