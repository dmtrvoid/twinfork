// A `git diff` that is read by its text: how it is asked for, so that the person's git settings have no say in it, and
// how a name in it is read. A leaf: it starts no git and imports nothing, so pure code may have it.

/** Before `diff`: the names of files as they are, a blank context line with its space, a hunk of its own for every change. */
const PINNED_CONFIG = [
  "-c",
  "core.quotepath=false",
  "-c",
  "diff.suppressBlankEmpty=false",
  "-c",
  "diff.interHunkContext=0",
];

/**
 * Flags of a `git diff` that is read by its text. Nothing of the person's git settings, or of the repository's, changes
 * what is read: colors, the prefixes of names, an external differ or a text converter, how a submodule is said.
 */
const PINNED_FLAGS = [
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  "--submodule=short",
  "--ignore-submodules=none",
];

/**
 * The arguments of a `git diff` that is read by its text: the settings and the flags go together, one without the other
 * is a diff the person's git still has a say in. `own` — the reader's own flags and the two commits; paths to follow.
 */
export const pinnedDiff = (...own: string[]): string[] => [
  ...PINNED_CONFIG,
  "diff",
  ...PINNED_FLAGS,
  ...own,
];

const ESCAPED: Record<string, string> = {
  a: "\x07",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
};

/** A path as git writes it: in quotes with C escapes when it holds a quote, a backslash or a control character. */
export function unquoted(path: string): string {
  if (!path.startsWith('"')) return path;
  const bytes: number[] = [];
  const utf8 = new TextEncoder();
  for (const [, octal, escaped, plain] of path
    .slice(1, -1)
    .matchAll(/\\([0-7]{3})|\\(.)|([^\\]+)/g)) {
    if (octal) bytes.push(Number.parseInt(octal, 8));
    else bytes.push(...utf8.encode(plain ?? ESCAPED[escaped ?? ""] ?? escaped));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/**
 * The file a `--- ` or `+++ ` line of a patch names; null — that version has none (`/dev/null`). Git ends a name that
 * holds a space with a tab, after the closing quote of a quoted one.
 */
export function namedBy(line: string): string | null {
  const name = unquoted(line.slice(4).replace(/\t$/, ""));
  return name === "/dev/null" ? null : name.replace(/^[ab]\//, "");
}
