// What a stopped review leaves on disk, in the words of `twinfork stop` (42 stopped pairs were never cleaned,
// ~1.6 GB each — 19.7 GB nobody knew of). A leaf: strings over numbers.

/** «420 MB», «1.6 GB»: a folder's size from `du -sk`. */
export function sizeWord(kb: number): string {
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(1)} GB`;
  if (kb >= 1024) return `${Math.round(kb / 1024)} MB`;
  return `${kb} KB`;
}

/** The folder as a person reads it: under the home folder — with «~». */
export const homeShort = (path: string, home: string): string =>
  home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;

const where = (kb: number | null, dir: string): string =>
  kb === null ? dir : `${sizeWord(kb)}, ${dir}`;

export const STOP_DISK = {
  /** After `stop <branch>`: the pair's folder stays. */
  one: (branch: string, kb: number | null, dir: string): string =>
    `Its worktrees and Postgres data stay on disk (${where(kb, dir)}): \`npx twinfork clean ${branch}\` removes them, the review itself is archived.`,
  /** After `stop --all`: the repository's folder of pairs stays. */
  all: (kb: number | null, dir: string): string =>
    `Their worktrees and Postgres data stay on disk (${where(kb, dir)}): \`npx twinfork clean --all\` removes them, the reviews themselves are archived.`,
};
