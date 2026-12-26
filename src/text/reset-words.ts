// What `twinfork reset` says: before — everything it deletes, after — what stays and why. A leaf: strings over facts.
import { sizeWord } from "./disk-words.js";
import { counted } from "./labels.js";

const SHOWN = 5;

/** «a, b, c and 4 more». */
const some = (names: readonly string[]): string =>
  names.length > SHOWN
    ? `${names.slice(0, SHOWN).join(", ")} and ${names.length - SHOWN} more`
    : names.join(", ");

export interface ResetPlan {
  root: string;
  /** The branches with a review. */
  reviews: readonly string[];
  traces: {
    folder: string | null;
    elsewhere: ReadonlyArray<{ root: string; files: readonly string[] }>;
  };
  cache: { dir: string; kb: number | null } | null;
}

export function resetPlan({ root, reviews, traces, cache }: ResetPlan): string[] {
  return [
    `This removes Twinfork from ${root}, for good — nothing is archived:`,
    ...(reviews.length
      ? [
          `  • ${counted(reviews.length, "review", "reviews")} with everything running: ${some(reviews)}`,
        ]
      : []),
    ...(traces.folder
      ? [`  • ${traces.folder}: the config, your decisions and comments, recorded scenarios`]
      : []),
    ...traces.elsewhere.map(
      (w) =>
        `  • ${counted(w.files.length, "uncommitted file", "uncommitted files")} in ${w.root}/.twinfork`,
    ),
    ...(cache
      ? [
          `  • ${cache.dir}: worktrees, databases and logs of the reviews${cache.kb === null ? "" : ` (${sizeWord(cache.kb)})`}`,
        ]
      : []),
  ];
}

export interface ResetDone {
  name: string;
  tracked: number;
  branches: readonly string[];
  pasted: readonly string[];
  /** The commands that take the agents' plugins off this machine; none is installed — empty. */
  plugins: readonly string[];
}

export function resetDone({ name, tracked, branches, pasted, plugins }: ResetDone): string[] {
  const stays = [
    ...(branches.length
      ? [
          `  • .twinfork/ in the commits of ${some(branches)}: a review of such a branch starts with what is committed there.`,
        ]
      : []),
    ...(tracked
      ? [
          `  • ${counted(tracked, "file", "files")} of .twinfork/ had been committed: git status shows them deleted, \`git restore .twinfork\` brings them back.`,
        ]
      : []),
    ...(pasted.length
      ? [`  • The block for the agent in ${pasted.join(", ")}: your file, take it out by hand.`]
      : []),
    ...plugins.map((p) => `  • The agent's plugin, one for the whole machine: \`${p}\``),
    "  • What the browser remembers of the portal (theme, hints already shown): a private window starts without it.",
  ];
  return [
    `Twinfork is removed from ${name}: the next \`npx twinfork\` is a first run.`,
    "What stays:",
    ...stays,
  ];
}
