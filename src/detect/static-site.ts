// A project that is only files: an index.html at the top of the repository or of its usual web folder, and
// nothing that starts a server. Twinfork serves such a folder itself (`static` in the config, src/static-site);
// `draftConfig` takes this finding only when no service was found, so a project with a dev server keeps it.
import { posix } from "node:path";
import type { Detector } from "./types.js";

/** Where a site's files live, in the order they are looked at: the first with an index.html wins. */
const FOLDERS = [".", "public", "site", "www", "docs"];
/** The routes a draft lists at most: the folder's own pages, not a whole generated site. */
const MAX_PAGES = 20;

export const detectStaticSite: Detector = (project) => {
  for (const dir of FOLDERS) {
    const at = (name: string) => posix.join(dir, name);
    if (project.read(at("index.html")) === undefined) continue;
    const pages = project
      .list(dir)
      .filter((n) => /\.html?$/i.test(n) && n !== "index.html" && project.read(at(n)) !== undefined)
      .sort()
      .slice(0, MAX_PAGES - 1);
    return [{ kind: "static-site", dir, pages, source: at("index.html"), confidence: "sure" }];
  }
  return [];
};
