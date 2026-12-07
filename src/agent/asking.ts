// When the page last asked the person in a native dialog (alert, confirm, prompt). Its answer is the person's,
// not the branch's: a click that asked and then did nothing in one version (a confirm() answered
// «Cancel» in base) is the versions parting by an answer, not a step of no effect. The dialog
// still opens and answers as the page made it; only the moment is noted.
let asked = Number.NEGATIVE_INFINITY;

/** Wraps the window's native dialogs once, before the app's code runs. */
export function watchAsking(w: Window = window): void {
  for (const name of ["alert", "confirm", "prompt"] as const) {
    const native = w[name] as (...args: unknown[]) => unknown;
    if (typeof native !== "function") continue;
    (w as unknown as Record<string, unknown>)[name] = function (this: Window, ...args: unknown[]) {
      asked = performance.now();
      return native.apply(this, args);
    };
  }
}

/** The page asked the person since `t` (performance time). */
export const askedSince = (t: number): boolean => asked >= t;
