// J / K of the key table while the panel of code is open (keys.ts) walk its changes. A leaf, so the key
// table's node tests do not load the panel (React, the `@/` paths): the open panel registers how it steps, and unregisters.

let stepper: ((by: 1 | -1) => void) | null = null;

export function setCodeStepper(step: ((by: 1 | -1) => void) | null): void {
  stepper = step;
}

/** One step of the open panel; false — none is open. */
export function stepCode(by: 1 | -1): boolean {
  if (!stepper) return false;
  stepper(by);
  return true;
}
