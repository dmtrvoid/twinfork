// The words of «↺ Reset DBs ▾» in the compare screen's toolbar and of
// the keeper's journal about points. A leaf: plain strings and functions over strings.

/** The point the pair makes itself, right after the seed of a fresh database. */
export const AFTER_SEEDS = { id: "after_seeds", name: "after seeds" } as const;

/** The point before the review's user is made (`login.create`): what a guest is shown. */
export const BEFORE_USER = { id: "before_user", name: "before the review's user" } as const;

export const POINTS_WORDS = {
  button: "Reset DBs",
  heading: "Reset both databases to…",
  auto: "auto",
  manual: "manual",
  none: "No points yet",
  saveNow: "+ Save point now…",
  namePlaceholder: "Name (optional)",
  save: "Save point",
  /** The button while a reset or a save waits for both versions to come back. */
  busy: "Resetting…",
  saving: "Saving…",
  /** The «×» of the line, as the other lines of the screen say it (BehindLine). */
  close: "Dismiss",
} as const;

/** Longest name a person may give a point (the field and the keeper's check). */
export const POINT_NAME_MAX = 80;

/** A point without a name of its own: «point 2». */
export const defaultPointName = (n: number) => `point ${n}`;

/** The line after a reset. */
export const resetDone = (name: string) => `Both databases reset to “${name}”. Pages reloaded.`;
/** The line after a save: the services restart for the copy as for a reset. */
export const savedDone = (name: string) => `Point “${name}” saved. Pages reloaded.`;
/** The line when the keeper refused or the versions did not come back. */
export const resetFailed = (error: string) => `Reset failed: ${error}`;
export const saveFailed = (error: string) => `Point not saved: ${error}`;

/** A change's way was played on data somebody has changed since the review began, and did not get to the change: its card. */
export const OLD_DATA_WORDS = {
  /** `what` — as the step names it: “Pay”. */
  gone: (what: string) => `there is no ${what} to press any more.`,
  changed: "The data has changed since the review began.",
  unsure: "The data may have changed since the review began.",
  takes:
    "Both versions can go back to the data they began with. What you added or changed yourself goes too; your decisions stay.",
  button: "↺ Put the data back and show",
} as const;

/** The journal of the version's step that starts it again after a reset or a save. */
export const journalReset = (name: string) => `database reset to the point “${name}”`;
export const journalSaved = (name: string) => `database saved as the point “${name}”`;
export const journalAuto = `database saved as the point “${AFTER_SEEDS.name}”`;
export const journalAutoFailed = (error: string) =>
  `the point “${AFTER_SEEDS.name}” was not saved: ${error}`;
export const journalGuest = `database saved as the point “${BEFORE_USER.name}”`;
export const journalGuestFailed = (error: string) =>
  `the point “${BEFORE_USER.name}” was not saved, a change only a guest sees is shown on the data with the user: ${error}`;
