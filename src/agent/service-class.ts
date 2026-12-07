// The agent's own service classes (`__tf-hover` …, see pseudo.ts) sit in the app's class lists.
// Toggling them is not a change of the page: the mutation filter must not see it as one.
import { escapeRe } from "../text/regex.js";
import { PSEUDO_CLASS_PREFIX } from "./pseudo.js";

const SERVICE = new RegExp(`(^|\\s)${escapeRe(PSEUDO_CLASS_PREFIX)}\\S+`, "g");

/** A class attribute without our service classes. */
export const withoutService = (value: string | null): string =>
  (value ?? "").replace(SERVICE, "").trim();

/** Did a class attribute change by more than our service classes? */
export const onlyServiceChanged = (before: string | null, after: string | null): boolean =>
  withoutService(before) === withoutService(after);
