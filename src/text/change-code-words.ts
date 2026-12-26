// The words of the strip with a change's code under the site (src/portal/app/compare/ChangeCode.tsx). A leaf.
import { counted, plural } from "./labels.js";

export const CHANGE_CODE = {
  /** The strip's name for a screen reader. */
  name: "Code of the change",
  title: "Code",
  close: "Close",
  tabs: "Files of this change",
  isNew: "new",
  deleted: "deleted",
  needed: (n: number): string => `Needed for it · ${counted(n, "file", "files")}`,
  tests: (n: number): string => `Tests · ${counted(n, "file", "files")}`,
  reading: "Reading the lines…",
  /** Git did not answer. */
  failed: "The lines could not be read",
  /** A binary, or a file whose lines the branch has moved on from. */
  noLines: "No lines to show",
  /** No piece of the diff is named by the change. */
  noCode: "No code is named for this change",
} as const;

/** What of the file is this change's and what is not; null — all of it is. */
export function codeNote(f: {
  places: number;
  others: number;
  untold: number;
  also: readonly string[];
}): string | null {
  const { places, others, untold, also } = f;
  const said = [
    also.length && `Some of these lines are also part of «${also.join("», «")}».`,
    others &&
      `${others} other ${plural(others, "place in this file belongs to another change", "places in this file belong to other changes")}.`,
    untold &&
      `${counted(untold, "place", "places")} in this file ${plural(untold, "is", "are")} in no change.`,
  ].filter((x) => !!x);
  if (!said.length) return null;
  return [`${counted(places, "place", "places")} of this change.`, ...said].join(" ");
}

/** File names for the tabs: the name alone, with its folder where two files have the same one. */
export function tabNames(paths: readonly string[]): string[] {
  const name = (p: string, parts: number) => p.split("/").slice(-parts).join("/");
  const alone = paths.map((p) => name(p, 1));
  return paths.map((p, i) => {
    let parts = 1;
    const twins = paths.filter((_, k) => k !== i && alone[k] === alone[i]);
    while (parts < p.split("/").length && twins.some((t) => name(t, parts) === name(p, parts)))
      parts++;
    return name(p, parts);
  });
}
