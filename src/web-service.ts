// Whether a service of a version serves pages — the one place that decides it. Two signs, read at
// two moments: before the services start only the folder can tell (an index.html or a frontend
// framework's config at its top: the environment points its URLs to the proxy); once it
// answers, its answer to «/» can (text/html: the screen opens it in a frame, the branch map reads
// its files). The folder is the answer before start-up, the probe confirms it; where they part,
// the `health` step says so — the URLs of the environment and the frames went different ways.
// Add a folder sign only from a live project that needs it (CRA, Rails — with an example).
import { readdirSync } from "node:fs";
import { signInFields } from "./compare/sign-in.js";
import { attribute } from "./text/html-tag.js";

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
/** The one wait of the probe: its redirects and the text of the page it ends on. */
const PROBE_WAIT_MS = 5000;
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
    const { first, last } = await followOwn(port, "/", AbortSignal.timeout(PROBE_WAIT_MS));
    await last?.body?.cancel();
    return isHtml(last ?? first);
  } catch {
    return null;
  }
}

const isHtml = (res: Response) => (res.headers.get("content-type") ?? "").includes("text/html");

/**
 * The same probe, with the page it ended on read as well: `signIn` — the path of that page when it is a sign-in page
 * (`signInHtml`). The wait of 5 s holds the page's text too: a page still coming then, one over MAX_PAGE_BYTES (fields
 * past the limit would change the answer) or one that breaks off is HTML of which nothing more is known.
 * An app that goes to its sign-in in the browser (a client-side router) answers «/» with a shell that has no form: not
 * seen here, the review's screen says it.
 */
export async function firstPage(port: number): Promise<{ html: boolean; signIn?: string } | null> {
  try {
    const { first, last } = await followOwn(port, "/", AbortSignal.timeout(PROBE_WAIT_MS));
    const html = isHtml(last ?? first);
    if (!last) return { html };
    if (!html) {
      await last.body?.cancel();
      return { html };
    }
    const text = await pageText(last).catch(() => null);
    return text !== null && signInHtml(text)
      ? { html, signIn: new URL(last.url).pathname }
      : { html };
  } catch {
    return null;
  }
}

/** A first page larger than this is not read for a sign-in form. */
const MAX_PAGE_BYTES = 1024 * 1024;

/** The text of a page; null — it is over the limit. */
async function pageText(res: Response): Promise<string | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the body.
  for await (const part of res.body ?? []) {
    size += part.length;
    if (size > MAX_PAGE_BYTES) return null;
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** What is text of the page and not its elements: a comment, a script, a template, what shows with no scripts only. */
const NOT_ELEMENTS =
  /<!--[\s\S]*?(?:-->|$)|<(script|style|template|noscript|textarea)(?=[\s/>])[\s\S]*?(?:<\/\1\s*>|$)/gi;
/** An `<input>` tag; a «>» inside a quoted value does not end it. */
const INPUT_TAG = /<input(?=[\s/>])((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi;

/**
 * Is this HTML a sign-in page, by the rule of the snapshot (`signInFields`). What is visible is not known without a
 * browser: a field counts as visible unless it is `type="hidden"` or has the `hidden` attribute itself, so a form in a
 * closed dialog or under a hidden parent reads as shown.
 */
export function signInHtml(html: string): boolean {
  const tags = [...html.replace(NOT_ELEMENTS, "").matchAll(INPUT_TAG)].map((m) => m[1] ?? "");
  return signInFields(
    tags.map((tag) => {
      const type = attribute(tag, "type")?.trim();
      return {
        type,
        autocomplete: attribute(tag, "autocomplete") ?? undefined,
        visible: type?.toLowerCase() !== "hidden" && attribute(tag, "hidden") === null,
      };
    }),
  );
}

/**
 * GET `path` and the redirects that stay within the service (the same port on a loopback name). `first` — what `path`
 * itself said; `last` — where the way ended, its body left for the caller to read or cancel; null when it could not be
 * followed to an end. Throws when nothing answers.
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
    first ??= res;
    const where = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (where === null) return { first, last: res };
    await res.body?.cancel();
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
    const { last } = await followOwn(port, path, signal);
    await last?.body?.cancel();
    return last?.status ?? null;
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
