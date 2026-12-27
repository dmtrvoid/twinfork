// «It cannot be shown»: the agent's word on a change no scenario brings to the screen — why, of a closed list, what was and what
// is, and the test that tells the versions apart. There is no «other» in the list on purpose: each reason in it asks for a step
// scenarios do not have yet, or names what no step will ever do, and «other» would gather everything. A leaf.

/** The first four — no scenario makes it happen; the next two — Twinfork does not see it; the last three — no step ever will. */
export const CANNOT_WHY = [
  "clock",
  "outside-answer",
  "not-a-person",
  "two-people",
  "goes-out",
  "log",
  "device",
  "production",
  "load",
] as const;
export type CannotWhy = (typeof CANNOT_WHY)[number];

export interface Cannot {
  why: CannotWhy;
  before: string;
  after: string;
  /** «payment.test.ts › failed charge»: the test that tells the versions apart, as the agent names it. */
  test?: string;
}

const said = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

const isWhy = (x: unknown): x is CannotWhy => (CANNOT_WHY as readonly unknown[]).includes(x);

/** One reading for `reasons.json`, `twinfork reply` and the review's file. */
export function readCannot(
  x: unknown,
): { ok: true; cannot: Cannot } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  if (typeof x !== "object" || x === null || Array.isArray(x))
    return no("`cannot` — an object with `why`, `before` and `after`");
  const { why, before, after, test } = x as Record<string, unknown>;
  if (!isWhy(why)) return no(`\`cannot.why\` — one of: ${CANNOT_WHY.join(", ")}`);
  if (!said(before)) return no("`cannot.before` — what the app did, in words");
  if (!said(after)) return no("`cannot.after` — what the app does now, in words");
  if (test !== undefined && !said(test))
    return no("`cannot.test` — a test file and its case: “payment.test.ts › failed charge”");
  const named = said(test);
  return {
    ok: true,
    cannot: { why, before: said(before), after: said(after), ...(named ? { test: named } : {}) },
  };
}

/** The file of the test the agent names, among `files` (repo-relative)? */
export function namesTest({ test }: Cannot, files: readonly string[] | undefined): boolean {
  const file = test?.split(/\s*[›>]\s*/)[0]?.trim();
  return !!file && !!files?.some((f) => f === file || f.endsWith(`/${file}`));
}
