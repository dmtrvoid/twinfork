// What Esc closes when the comment box and the lens are both open: the one opened last — it is on top. Each
// says when it opens and closes; each Esc listener acts only while its own is the top one.

export type EscLayer = "composer" | "lens" | "test-card" | "code" | "data" | "row" | "page";

const order: EscLayer[] = [];

/** The layer opened: it is on top now. */
export function raise(layer: EscLayer) {
  drop(layer);
  order.push(layer);
}

/** The layer closed. */
export function drop(layer: EscLayer) {
  const at = order.indexOf(layer);
  if (at >= 0) order.splice(at, 1);
}

/** The layer Esc closes now; null — neither is open. */
export const escTop = (): EscLayer | null => order.at(-1) ?? null;
