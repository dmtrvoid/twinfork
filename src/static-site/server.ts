// Twinfork's own server for a project that is only files — a landing page with no framework and no server of its own
// (`services.<name>.static` in the config). Run as a process of the version, like any service's command:
// `node server.js <folder> <portEnv>`; it serves the folder on the port the variable holds, on loopback only.
// Every answer is `no-store`: the version's files change with every round, a cached page would be the last round's.
import { createReadStream, type Stats, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".pdf": "application/pdf",
  ".webmanifest": "application/manifest+json",
};

const statOf = (path: string): Stats | undefined => {
  try {
    return statSync(path);
  } catch {
    return undefined;
  }
};

/** What a URL path names inside the folder: the file, its size, and whether it is a folder's `index.html`. */
export interface Found {
  path: string;
  size: number;
  /** The folder's `index.html` stands for the folder: asked without its slash, the answer sends to it with one. */
  index: boolean;
}

/**
 * The file a URL path names inside `root`: the file itself, `index.html` of a folder, `<path>.html` for a clean URL
 * (`/about` → `about.html`); undefined — none, or the path leaves the folder.
 */
export function fileFor(root: string, urlPath: string): Found | undefined {
  let path: string;
  try {
    path = decodeURIComponent(urlPath);
  } catch {
    return undefined;
  }
  if (path.includes("\0")) return undefined;
  const abs = resolve(root, `.${path.startsWith("/") ? path : `/${path}`}`);
  if (abs !== root && !abs.startsWith(root + sep)) return undefined;
  const file = (at: string, index = false): Found | undefined => {
    const st = statOf(at);
    return st?.isFile() ? { path: at, size: st.size, index } : undefined;
  };
  if (statOf(abs)?.isDirectory()) return file(join(abs, "index.html"), true);
  return file(abs) ?? file(`${abs}.html`);
}

export function handler(root: string) {
  const top = resolve(root);
  return (req: IncomingMessage, res: ServerResponse) => {
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      res.end("Only GET and HEAD: these are files.\n");
      return;
    }
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    const file = fileFor(top, pathname);
    if (!file) {
      res.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(method === "HEAD" ? undefined : `No file for ${pathname} in this version.\n`);
      return;
    }
    // A folder asked without its slash: relative links of its index.html resolve against the folder only with it.
    if (file.index && !pathname.endsWith("/")) {
      res.writeHead(301, { Location: `${pathname}/`, "Cache-Control": "no-store" });
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": TYPES[extname(file.path).toLowerCase()] ?? "application/octet-stream",
      "Content-Length": file.size,
      "Cache-Control": "no-store",
    });
    if (method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(file.path)
      .on("error", () => res.destroy())
      .pipe(res);
  };
}

/**
 * Serves the folder at 127.0.0.1 and ::1 — the rule of `listenLoopback` (src/ports.ts): either address taken is a refusal,
 * no IPv6 loopback on the machine is not. Not that function itself: this module is a leaf with `node:` imports only, so the
 * process starts from the sources too (a relative `.js` import does not resolve there).
 */
export async function serve(root: string, port: number): Promise<void> {
  const handle = handler(root);
  const listen = (host: string) =>
    new Promise<void>((done, fail) => {
      const server = createServer(handle);
      server.once("error", fail);
      server.listen(port, host, () => done());
    });
  await listen("127.0.0.1");
  await listen("::1").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "EADDRINUSE") throw e;
  });
}

const isMain =
  process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const [root = ".", portEnv = "PORT"] = process.argv.slice(2);
  const port = Number(process.env[portEnv]);
  if (!Number.isInteger(port) || port <= 0) {
    console.error(
      `Twinfork static server: ${portEnv} holds no port (${process.env[portEnv] ?? "unset"})`,
    );
    process.exit(1);
  }
  serve(resolve(root), port).then(
    () => console.log(`Twinfork serves the files of ${resolve(root)} on localhost:${port}`),
    (e: Error) => {
      console.error(`Twinfork static server: ${e.message}`);
      process.exit(1);
    },
  );
}
