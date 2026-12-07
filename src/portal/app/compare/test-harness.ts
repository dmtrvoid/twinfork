// For the browser tests of a harness page (a small Vite entry that draws one part of the
// app): the build, the static server and the browser that were copied into every such file.
// `buildHarness()` builds the page into its own temporary folder, serves it, and opens a browser;
// `close()` closes all three. What differs between the files stays with them: the page's root and alias,
// extra routes (`handle`) in front of the static files, the host name the page is opened by.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { type Browser, chromium } from "playwright-core";
import { build } from "vite";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
};

export interface HarnessOptions {
  /** The folder with the harness page's `index.html`. */
  root: string;
  /** What `@` stands for in the page's imports (the app's `src/portal/app`). */
  appSrc: string;
  /** The name for the temporary folder (`twinfork-<name>-`). */
  name: string;
  /** Answers the request for `path` itself and returns true, or leaves it to the static files. */
  handle?: (path: string, res: ServerResponse) => boolean;
  /** The host the page is opened by; `127.0.0.1` by default. */
  host?: string;
}

export interface Harness {
  browser: Browser;
  /** `http://<host>:<port>`. */
  origin: string;
  /** The temporary folder: the build is in `built/` and the test may keep its own files here. */
  tmp: string;
  /** The browser, then the server and its open connections, then the temporary folder. */
  close(): Promise<void>;
}

/** Ready for `beforeAll` (give it a long timeout: the build is in it); `close` is for `afterAll`. */
export async function buildHarness(o: HarnessOptions): Promise<Harness> {
  const tmp = mkdtempSync(join(tmpdir(), `twinfork-${o.name}-`));
  const built = join(tmp, "built");
  let server: Server | undefined;
  let browser: Browser | undefined;
  const close = async () => {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
    rmSync(tmp, { recursive: true, force: true });
  };
  try {
    await build({
      configFile: false,
      root: o.root,
      logLevel: "silent",
      // its own cache: parallel UI files must not rebuild one another's deps
      cacheDir: join(tmp, "vite-cache"),
      plugins: [react(), tailwindcss()],
      resolve: { alias: { "@": o.appSrc } },
      build: { outDir: built, emptyOutDir: true },
    });
    const s = createServer((req, res) => {
      const path = new URL(req.url ?? "/", "http://x").pathname;
      if (o.handle?.(path, res)) return;
      try {
        const file = join(built, path === "/" ? "index.html" : path);
        const body = readFileSync(file);
        res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    server = s;
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
    browser = await chromium.launch();
    return {
      browser,
      origin: `http://${o.host ?? "127.0.0.1"}:${(s.address() as AddressInfo).port}`,
      tmp,
      close,
    };
  } catch (e) {
    await close();
    throw e;
  }
}
