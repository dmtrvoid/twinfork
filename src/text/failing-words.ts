// What the pair's screen and the CLI say when a version is up but its page fails: the `health` step stopped waiting on an
// HTTP 5xx, or the first page of the config's `routes` answers 404 or 5xx (`SideState.failing`) — the server runs, the page
// does not. The version counts as
// up and the review opens with the page as it is; these words say whose page fails, so «Both versions respond» is never
// the whole story. A leaf: the shape of `failing` and the sides are restated here.

type Side = "base" | "branch";
type Failing = Record<string, { status: number; path: string; cause: string; tail?: string[] }>;
export type FailingSides = Partial<Record<Side, Failing>>;

const failed = (f: FailingSides, s: Side) => Object.keys(f[s] ?? {}).length > 0;

/** The headline of a ready review whose page fails, by whose; null — none fails («Both versions respond» stands). */
export function failingTitle(f: FailingSides): string | null {
  const base = failed(f, "base");
  const branch = failed(f, "branch");
  if (base && branch) return "Both versions are up, but both pages fail";
  if (branch) return "Both versions are up, but the branch's page fails";
  if (base) return "Both versions are up, but the base's page fails";
  return null;
}

/** One line per failing service: «Branch · web answers HTTP 500 on /: «ReferenceError: …»». */
export function failingLines(f: FailingSides): string[] {
  const lines: string[] = [];
  for (const side of ["base", "branch"] as const) {
    for (const [name, x] of Object.entries(f[side] ?? {})) {
      const who = side === "base" ? "Base" : "Branch";
      lines.push(
        `${who} · ${name} answers HTTP ${x.status} on ${x.path}${x.cause ? `: «${x.cause}»` : ""}.`,
      );
    }
  }
  return lines;
}

/** After the lines: the review still opens, the failing page is in it. */
export const FAILING_TAIL = "The review opens with the page as it is — look before you decide.";
