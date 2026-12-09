// «A crash is always an item»: when the page last failed — an uncaught error, a rejection
// nobody caught, or an error the app reported (`console.error`: React's error boundary logs what it caught there). A click
// after which one version failed did not «do something» there: the versions did not part by a choice, the page broke, and
// what differs after it is a finding (`mirroring.ts`), not a consequence held back. Nothing of the page changes; only the
// moment is noted.
let failed = Number.NEGATIVE_INFINITY;
const note = () => {
  failed = performance.now();
};
/**
 * The words of the page's last uncaught error or unhandled rejection — what a blank page says of why (`Broken`). Not
 * `console.error`: a dev build prints its warnings there, and they are no reason a page did not draw.
 */
let lastWords: string | undefined;
const wordsOf = (e?: Event): string | undefined => {
  const ev = (e ?? {}) as Partial<ErrorEvent & PromiseRejectionEvent>;
  const what = ev.error ?? ev.reason ?? ev.message;
  const said = what instanceof Error ? `${what.name}: ${what.message}` : what;
  return typeof said === "string" && said.trim() ? said.trim() : undefined;
};
/**
 * What a browser says of its own layout and not of the page: `ResizeObserver loop …` (both wordings), reported as an
 * uncaught error by every page that resizes something in an observer. Not an error of the page, nothing on screen.
 */
export const isBrowserNoise = (words: string | undefined): boolean =>
  /^(Uncaught\s+)?(\w*Error:\s*)?ResizeObserver loop (completed with undelivered notifications|limit exceeded)/.test(
    (words ?? "").trim(),
  );

const uncaught = (e?: Event) => {
  note();
  const words = wordsOf(e);
  if (!isBrowserNoise(words)) lastWords = words ?? lastWords;
};

/** Listens to the window's errors and wraps its `console.error` once, before the app's code runs. */
export function watchFailing(w: Window = window): void {
  w.addEventListener("error", uncaught);
  w.addEventListener("unhandledrejection", uncaught);
  const c = (w as unknown as { console: Record<string, unknown> }).console;
  const native = c.error as ((...args: unknown[]) => unknown) | undefined;
  if (typeof native !== "function") return;
  c.error = function (this: Console, ...args: unknown[]) {
    note();
    return native.apply(this, args);
  };
}

/** The page failed since `t` (performance time). */
export const failedSince = (t: number): boolean => failed >= t;

/** The words of the page's last uncaught error (`lastWords`); undefined — none so far. */
export const lastError = (): string | undefined => lastWords;
