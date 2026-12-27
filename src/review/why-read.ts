// Why a change that cannot be shown is read instead: what Twinfork knows, or the agent's own word, a line each — for the row of the
// panel's block and for `feedback.md`. Pure.
import { EDIT_WORDS } from "../text/edit-words.js";
import { READ } from "../text/pile-words.js";
import { LADDER_WORDS } from "../text/place-words.js";
import type { ReadWhy } from "./types.js";

export interface WhyLine {
  text: string;
  /** `warn` — it speaks against the change being fine; `said` — the agent's own words. */
  tone?: "warn" | "said";
}

/** `named` — how the place names a file: whole, or by its last part where there is no room. */
export function whyLines(why: ReadWhy, named = (path: string): string => path): WhyLine[] {
  switch (why.is) {
    case "cannot": {
      const { why: reason, before, after, test } = why.cannot;
      return [
        { text: READ.cannot(reason), tone: "warn" },
        { text: READ.beforeAfter(before, after), tone: "said" },
        ...(test ? [{ text: why.testHolds ? READ.testHolds(test) : READ.testSaid(test) }] : []),
      ];
    }
    case "nowhere":
      return [
        {
          text: why.nowhere
            ? LADDER_WORDS.nowhere(why.nowhere.how, why.nowhere.files)
            : EDIT_WORDS.nothingWhy,
        },
      ];
    case "missed":
      return [{ text: LADDER_WORDS.missed(why.scenario), tone: "warn" }];
    case "reach-unknown":
      return [{ text: READ.unknown(why.scenario) }];
    case "tests-differ":
      return [{ text: LADDER_WORDS.testsDiffer(why.tests.map(named)), tone: "warn" }];
    case "tests-silent":
      return [{ text: why.red ? READ.testsRed(why.red.map(named)) : READ.testsSilent }];
    case "no-way":
      return [{ text: READ.noWay }];
    case "no-steps":
      return [{ text: READ.noSteps }];
  }
}
