// A service that is only files (`static: <folder>` in the config): Twinfork serves them itself with its own server
// (server.ts), started by the same path as any service's command — so the keeper, the logs and the health step need
// nothing of their own. The command names this Node and this build's server by absolute path: no `npx`, no download,
// no `twinfork` on PATH needed.
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import type { ServiceConfig } from "../config/schema.js";
import { shellQuote } from "../shell.js";

/** The server next to this module: `.js` in the build, `.ts` when Twinfork runs from its sources (tests). */
const serverPath = (): string =>
  fileURLToPath(
    new URL(import.meta.url.endsWith(".ts") ? "./server.ts" : "./server.js", import.meta.url),
  );

/** The shell command that starts the service: its own `command`, or Twinfork's server on its `static` folder. */
export function serviceCommand(svc: ServiceConfig): string {
  if (svc.static === undefined) return svc.command ?? "";
  return `exec ${[process.execPath, serverPath(), svc.static, svc.portEnv].map(shellQuote).join(" ")}`;
}

/** How a person reads what starts the service: the command, or «files of <folder>». */
export const serviceLabel = (svc: ServiceConfig): string =>
  svc.static === undefined ? (svc.command ?? "") : `files of ${svc.static} (served by Twinfork)`;

/**
 * The folder a service's pages are of, relative to the version's root: the files Twinfork serves (`static`), or the service's own
 * folder. The one answer for whoever ties an address to a file or a file to its service: what it serves (`pageMark`,
 * web-service.ts), what of the branch is its code and which page a file is (branchmap/), what a loaded path names. Where the
 * service is started is its `cwd`.
 */
export const pagesFolder = (svc: Pick<ServiceConfig, "cwd" | "static"> | undefined): string =>
  !svc
    ? "."
    : svc.static === undefined
      ? svc.cwd
      : posix.join(svc.cwd, svc.static).replace(/(?<=.)\/+$/, "");
