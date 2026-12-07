// The patterns of `test.exclude` (`e2e/**`, `**/*.e2e.ts`, `tests/ui/*.spec.ts`) against repo-relative paths. The
// usual corner only: `**` any folders (none too), `*` any characters inside one name, `?` one character; a pattern without a
// `/` matches the name in any folder (as .gitignore does). Pure.

import { escapeRe } from "../text/regex.js";

const cache = new Map<string, RegExp>();

function toRegExp(pattern: string): RegExp {
  const hit = cache.get(pattern);
  if (hit) return hit;
  const p = pattern.replace(/^\.\//, "").replace(/\/+$/, "/**");
  const anywhere = !p.includes("/");
  let re = "";
  for (let i = 0; i < p.length; i++) {
    const ch = p[i] as string;
    if (ch === "*" && p[i + 1] === "*") {
      // `**/` — any folders, none too; a trailing `**` — anything below
      if (p[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (ch === "*") re += "[^/]*";
    else if (ch === "?") re += "[^/]";
    else re += escapeRe(ch);
  }
  const out = new RegExp(`^${anywhere ? "(?:.*/)?" : ""}${re}$`);
  cache.set(pattern, out);
  return out;
}

export const matchesGlob = (path: string, pattern: string): boolean => toRegExp(pattern).test(path);

export const matchesAny = (path: string, patterns: readonly string[]): boolean =>
  patterns.some((p) => matchesGlob(path, p));
