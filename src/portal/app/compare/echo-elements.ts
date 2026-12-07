// The element items of the list that are an echo of a data root on screen — the canvas lights
// them through the group highlight (`pointGroup`) when the band «Data» or a row of a data group stands on them.
import { type Entry, isElement } from "../../../compare/list.js";
import type { EchoRef } from "../../../data/types.js";

/** The uids of the elements whose anchor keys are those of the echoes, in list order. */
export function elementsOf(entries: readonly Entry[], echoes: readonly EchoRef[]): string[] {
  const keys = new Set(echoes.flatMap((e) => e.keys));
  if (!keys.size) return [];
  return entries.filter((e) => isElement(e) && e.keys.some((k) => keys.has(k))).map((e) => e.uid);
}
