// The words of «the agent's scenario gave no change»: the list's item, the card under it and what goes to
// `feedback.md` — one place for them. A leaf: plain strings, no imports.

export const NO_CHANGE = {
  /** The tile's sign: an empty set, on a dashed tile without a kind's colour. */
  glyph: "∅",
  /** «Scenario “digest-default” · no change». */
  title: (scenario: string): string => `Scenario “${scenario}” · no change`,
  /** The line under the name. */
  detail: "agent's scenario, replayed in both versions — nothing differs at its end",
  /** The card under the selected item. */
  card: "The agent wrote this scenario to show a change. Both versions end the same.",
  /** The card's button that sends the item back to the agent (a remark). */
  object: "Object",
  /** The card's button that plays the scenario again. */
  replay: "▶ Replay",
  /** The file of the scenario, as `feedback.md` names it. */
  file: (scenario: string): string => `.twinfork/scenarios/${scenario}.json`,
  /** What `feedback.md` says of it, under the scenario's file. */
  said: "replayed in both versions, nothing differs at its end: the change it was written to show is not on screen",
} as const;
