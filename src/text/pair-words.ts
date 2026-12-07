// What the CLI says about a pair that is not (yet) a review with items: a start that failed, one still going, one stopped, one
// that is up and is still being compared. `review` ends with the failure's lines; `status` says the pair's state where it
// used to say «no review yet» (the review's items start when the keeper opens the review's first round — a moment after the pair is up — not with the pair). A leaf:
// the shapes of the pair and its steps are restated here.

type Side = "base" | "branch";
interface StepLike {
  id: string;
  state: string;
  error?: string;
  tail: string[];
}
interface PairLike {
  status: string;
  sides: Record<Side, { steps: StepLike[]; logs: string; ports?: Record<string, number> }>;
}

const quote = (branch: string) => (/^[\w./@-]+$/.test(branch) ? branch : `'${branch}'`);

/** The first step that failed, the base's before the branch's: the one the pair stopped at. */
function failedStep(pair: PairLike): { side: Side; step: StepLike; logs: string } | undefined {
  for (const side of ["base", "branch"] as const) {
    const step = pair.sides[side].steps.find((s) => s.state === "failed");
    if (step) return { side, step, logs: pair.sides[side].logs };
  }
  return undefined;
}

/** The cause as the portal's step shows it: the step's error, else the last line of its tail. */
const causeOf = (s: StepLike) => s.error ?? s.tail.at(-1) ?? "no output";

/** The lines that end a failed start: which step of which version, why, where the log is, how to run it again. */
export function failedStartLines(pair: PairLike, branch: string, portal?: string): string[] {
  const at = failedStep(pair);
  const again = `twinfork review ${quote(branch)}`;
  if (!at) {
    return [
      "The review did not come up — no step says why.",
      `  Run again: ${again}${portal ? ` · portal: ${portal}` : ""}`,
    ];
  }
  const who = at.side === "base" ? "the base version" : "the branch version";
  return [
    `Failed: step ${at.step.id} of ${who} — ${causeOf(at.step)}`,
    `  Log: ${at.logs}/${at.step.id}.log`,
    `  Run again after the fix: ${again}${portal ? ` · or restart the step in the portal: ${portal}` : ""}`,
  ];
}

/** `status` where the review has no items: what the pair of the branch is doing, or the plain «no review yet». */
export function pairStateLines(
  pair: PairLike | undefined,
  branch: string,
  given: boolean,
  portal?: string,
): string[] {
  const b = quote(branch);
  const noReview = given
    ? `“${branch}” has no review yet — start one: twinfork review ${b}`
    : "This branch has no review yet.";
  if (!pair) return [noReview];
  const open = portal ? ` Portal: ${portal}` : "";
  switch (pair.status) {
    case "ready":
      return [
        `“${branch}” is up — both versions respond; the keeper is still comparing them, so there are no counters yet. Ask again in a few seconds.${open}`,
      ];
    case "starting":
      return [`“${branch}” is still starting — \`twinfork review ${b}\` shows the steps.`];
    case "stopped":
      return [`“${branch}” has a stopped review — \`twinfork review ${b}\` starts it again.`];
    case "failed":
      return [
        `“${branch}” has no review: its start failed.`,
        ...failedStartLines(pair, branch, portal).map((l) => `  ${l}`),
      ];
    default:
      return [noReview];
  }
}

/** The web services' ports of both versions: `base web :5173 · branch web :5174` (a version that is not up has none). */
export function portsLine(pair: PairLike): string {
  const parts = (["base", "branch"] as const).flatMap((side) =>
    Object.entries(pair.sides[side].ports ?? {}).map(([name, port]) => `${side} ${name} :${port}`),
  );
  return parts.join(" · ");
}

/** `status` of a folder whose own branch has no review while other branches have a pair: which, in what state, on which ports. */
export function otherPairsLines(pairs: Array<PairLike & { branch: string }>): string[] {
  if (!pairs.length) return [];
  return [
    "Reviews running here — `twinfork status <branch>` for the counters:",
    ...pairs.map((p) => {
      const ports = p.status === "ready" ? portsLine(p) : "";
      return `  ${p.branch}  ${p.status}${ports ? `  ${ports}` : ""}`;
    }),
  ];
}
