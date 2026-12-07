// One 2D context for measuring text in the page (the caret's text, the overlay's label words), made on first use.

let ctx: CanvasRenderingContext2D | null = null;
export const measureContext = (): CanvasRenderingContext2D | null =>
  (ctx ??= document.createElement("canvas").getContext("2d"));

/** Widths already measured, by font and text: the overlay redraws its labels every frame of a scroll. */
const widths = new Map<string, number>();
const WIDTHS_MAX = 500;

/** The width of `text` in `font`, unscaled; null — the page gives no canvas. */
export function textWidth(font: string, text: string): number | null {
  const key = `${font}\n${text}`;
  const had = widths.get(key);
  if (had !== undefined) return had;
  const c = measureContext();
  if (!c) return null;
  c.font = font;
  const w = c.measureText(text).width;
  if (widths.size >= WIDTHS_MAX) widths.clear();
  widths.set(key, w);
  return w;
}
