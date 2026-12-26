// One 2D context for measuring text in the page (the caret's text, the overlay's label words), made on first use.

let ctx: CanvasRenderingContext2D | null = null;
export const measureContext = (): CanvasRenderingContext2D | null =>
  (ctx ??= document.createElement("canvas").getContext("2d"));
