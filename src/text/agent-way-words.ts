// The words of the card at the top of «Decide» while the screen walks the agent's scenario by itself, on opening the review:
// the person did not ask for the run, so the list says what goes on, that items are still coming, and what Stop costs. A leaf: plain strings.

export const AGENT_WAY = {
  title: "Going to the change",
  /** «The agent's scenario settings-notifications, step 2 of 4 — click “Notifications” in both versions.» */
  lead: "The agent's scenario",
  step: (k: number, n: number) => `, step ${k} of ${n}`,
  both: "in both versions",
  /** The branch left more than one scenario: they play one after another. */
  queue: (i: number, n: number) => `scenario ${i} of ${n}`,
  wait: "More items may come — wait a few seconds.",
  /** The spinner beside «Decide N»: the count is not final yet. */
  finding: "Still finding items",
  /** A quiet link, not a button: a button drew the first click. */
  stop: "Stop (Esc)",
  /** What Stop costs, before it. */
  stopCost: "Stopping loses the items past this step",
};
