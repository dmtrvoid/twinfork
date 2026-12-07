// Where the scenario player's strip stands: at the bottom by default, at the top on request
// (the person's choice, remembered under the key the browsers already hold).
import { remembered } from "../../lib/remembered";

export type PlayerSide = "top" | "bottom";

export const playerSide = remembered<PlayerSide, "bottom">(
  "twinfork.player",
  ["top", "bottom"],
  "bottom",
);
