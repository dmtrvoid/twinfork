// Which folder of the repo a path is in. Each config service lives in a folder (`cwd`, or the `static` one Twinfork serves); the deepest
// one that holds a path owns it. One rule for the branch map (a changed file's service,
// branchmap/link.ts) and the data analysis (the web app a file is code of, data/locate.ts).
// And which repo file a dev server serves at an address (`servedFile`): one rule for the line of code an
// item's card names (data/locate.ts `Locator.fileAt`) and the file the branch map credits with that item
// (branchmap/link.ts).
// A leaf: no imports.

/** A repo path in a folder, whole segments; «.» and «» hold everything. */
export const under = (path: string, dir: string): boolean =>
  dir === "." || dir === "" || path === dir || path.startsWith(`${dir.replace(/\/+$/, "")}/`);

/** Of named folders, the name of the deepest one that holds the path; none — no folder does. */
export function ownerOf(path: string, folders: Record<string, string>): string | undefined {
  return Object.entries(folders)
    .filter(([, dir]) => under(path, dir))
    .sort((a, b) => b[1].length - a[1].length)[0]?.[0];
}

/**
 * A module's address in webpack (Next dev): the scheme and its namespace, a layer
 * («(app-pages-browser)», «(ssr)»), «./» and a query around the path inside the app —
 * `webpack-internal:///(app-pages-browser)/./src/x.tsx`, `webpack://_N_E/./src/x.tsx?3a1f`.
 */
const WEBPACK = /^webpack(?:-internal)?:\/\/[^/]*\/(?:\([^)/]*\)\/)?(?:\.\/)?([^?#]*)/;

/** The path inside the app of a webpack address, else the address without its leading «/». */
export const ownPath = (served: string): string =>
  WEBPACK.exec(served)?.[1] ?? served.replace(/^\//, "");

/** The path a dev server serves a file at, without «/», Vite's «/@fs» and webpack's wrapping. */
export const servedPath = (served: string): string => ownPath(served).replace(/^@fs(?=\/)/, "");

/** A repo file that can be the one served at `path`: one ends with the other, whole segments. */
export const tailOf = (file: string, path: string): boolean =>
  file.endsWith(`/${path}`) || path.endsWith(`/${file}`);

/**
 * Of `files`, the one a dev server serves at `served` («/src/x.tsx» ↔ «apps/web/src/x.tsx»): the same path,
 * else the shortest one it ends with — a front file (`layer` «web») before any other.
 */
export function servedFile<F extends { path: string; layer: string }>(
  files: readonly F[],
  served: string,
): F | undefined {
  const path = servedPath(served);
  const exact = files.find((f) => f.path === path);
  if (exact) return exact;
  return files
    .filter((f) => tailOf(f.path, path))
    .sort(
      (a, b) =>
        Number(b.layer === "web") - Number(a.layer === "web") || a.path.length - b.path.length,
    )[0];
}
