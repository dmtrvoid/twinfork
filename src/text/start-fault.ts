// Whose failure is it when a start stops at a step: how Twinfork starts the project (`.twinfork/config.yml`), or the branch's
// own code. The base answers it: the branch did not touch its code, so a base that fails means the setup, and a base that
// passed the same step means the branch. The two versions start side by side, so the branch may fail first: until the base
// is past that step nobody knows, and naming the branch would send an agent to fix the wrong thing. A leaf.

export type Side = "base" | "branch";
export interface StepLike {
  id: string;
  state: string;
  error?: string;
  tail: string[];
}
type Versions<S extends StepLike> = Record<Side, { steps: S[] }>;

export interface StartFault<S extends StepLike> {
  side: Side;
  step: S;
  /**
   * `setup` — the base fails; `branch` — the base passed this step; `unknown` — the base is not there yet;
   * `cut` — the keeper's own end cut the step short, nobody's fault.
   */
  whose: "setup" | "branch" | "unknown" | "cut";
  /** The setup's failure: the branch fails the same step. */
  both: boolean;
}

/** The keeper's own end leaves «interrupted: …» on the step it cut. */
const isCut = (s: StepLike) => s.error?.startsWith("interrupted:") === true;

export function startFault<S extends StepLike>(sides: Versions<S>): StartFault<S> | null {
  const failedOf = (side: Side) => sides[side].steps.find((s) => s.state === "failed");
  const base = failedOf("base");
  const branch = failedOf("branch");
  if (base) {
    const both = branch?.id === base.id;
    return { side: "base", step: base, whose: isCut(base) ? "cut" : "setup", both };
  }
  if (!branch) return null;
  const peer = sides.base.steps.find((s) => s.id === branch.id)?.state;
  const whose = isCut(branch)
    ? "cut"
    : peer === "pending" || peer === "running"
      ? "unknown"
      : "branch";
  return { side: "branch", step: branch, whose, both: false };
}
