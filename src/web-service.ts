// Whether a service of a version serves pages — the one place that decides it. Two signs, read at
// two moments: before the services start only the folder can tell (an index.html or a frontend
// framework's config at its top: the environment points its URLs to the proxy); once it
// answers, its answer to «/» can (text/html: the screen opens it in a frame, the branch map reads
// its files). The folder is the answer before start-up, the probe confirms it; where they part,
// the `health` step says so — the URLs of the environment and the frames went different ways.
// Add a folder sign only from a live project that needs it (CRA, Rails — with an example).
import { readdirSync } from "node:fs";

/** A page or a frontend framework's config at the top of a service folder: it serves pages. */
const WEB_MARK =
  /^(?:index\.html|angular\.json|(?:next|vite|nuxt|astro|svelte|remix)\.config\.[cm]?[jt]s)$/;

/** The folder's sign: the file that makes it a web app, or null — none (or no folder yet). */
export function pageMark(dir: string): string | null {
  try {
    return readdirSync(dir).find((f) => WEB_MARK.test(f)) ?? null;
  } catch {
    return null; // no folder (yet): the worktree is not made, or the version has no such service
  }
}

/** How many redirects of its own the service may take us through before «/» counts as no page. */
const MAX_HOPS = 5;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The probe: whether the service answers HTML on «/»; null — it did not answer (not up yet, or its
 * first page compiles past the wait): that says nothing about it, and is not to be kept.
 * A project that sends «/» to its own «/login» (a 3xx with no body) serves pages: the redirect is
 * followed by hand, and only within the service — the same port on a loopback name (the browser
 * will follow it there through the proxy). Where it cannot be followed (another port or host, a
 * ring, a chain past MAX_HOPS, an unreadable address) the answer of «/» itself decides, as it did
 * before: an Express `res.redirect` is a 3xx with text/html and counts as a page at any address
 * The whole chain has the one wait of 5 s.
 */
export async function answersHtml(port: number): Promise<boolean | null> {
  try {
    const { first, last } = await followOwn(port, "/", AbortSignal.timeout(5000));
    const res = last ?? first;
    return (res.headers.get("content-type") ?? "").includes("text/html");
  } catch {
    return null;
  }
}

/**
 * GET `path` and the redirects that stay within the service (the same port on a loopback name). `first` — what `path`
 * itself said; `last` — where the way ended, null when it could not be followed to an end. Throws when nothing answers.
 */
async function followOwn(
  port: number,
  path: string,
  signal: AbortSignal,
): Promise<{ first: Response; last: Response | null }> {
  let url = new URL(path, `http://localhost:${port}/`);
  const seen = new Set<string>();
  let first: Response | undefined;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    seen.add(url.href);
    const res = await fetch(url, { headers: { accept: "text/html" }, redirect: "manual", signal });
    await res.body?.cancel();
    first ??= res;
    const where = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (where === null) return { first, last: res };
    const next = URL.parse(where, url.href);
    const own =
      next?.protocol === "http:" && LOOPBACK.has(next.hostname) && next.port === String(port);
    if (!next || !own || seen.has(next.href)) break;
    url = next;
  }
  return { first: first as Response, last: null };
}

/** How long one page may take to answer: a dev server compiles its first page on request. */
const PAGE_WAIT_MS = 15_000;

/**
 * The HTTP status the page at `path` ends on, its own redirects followed; null — it did not answer, or the way leaves the
 * service: nothing is known about the page then.
 */
export async function pageStatus(
  port: number,
  path: string,
  stop: AbortSignal,
): Promise<number | null> {
  try {
    const signal = AbortSignal.any([stop, AbortSignal.timeout(PAGE_WAIT_MS)]);
    return (await followOwn(port, path, signal)).last?.status ?? null;
  } catch {
    return null;
  }
}

/**
 * The line for the `health` journal when the folder and the answer disagree; null — they agree,
 * or the service did not answer «/» (nothing to compare).
 */
export function webMismatch(
  service: string,
  mark: string | null,
  html: boolean | null,
): string | null {
  if (html === null || (mark !== null) === html) return null;
  return mark
    ? `${service}: its folder has ${mark}, a web app, but GET / answers no HTML — the environment points its URLs to a proxy the screen will not open`
    : `${service}: GET / answers HTML, but its folder has no index.html or frontend config — the environment points its URLs to the service itself, not to the proxy the screen opens it on (CORS origins, links)`;
}
