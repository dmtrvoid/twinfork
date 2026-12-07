// What the HTTP traffic of a version looks like, said without knowing who looks at it: the shape of
// a JSON body (shape.ts) and, here, which of two versions' requests are «the same request» — the
// path as a template (ids → «:id», text/ids.ts `templateSegments`), the noise of static assets and
// dev servers left out, the requests of the two sides grouped by method and template. The pair
// keeper's findings of the backend comparison (src/backend/compare.ts), the requests of the data comparison (src/data/requests.ts)
// and the proxy take it from here; none of them imports another to get it. A leaf: it needs only
// the ids of src/text.
import { isPerVersionId, templateSegments } from "../text/ids.js";

/** What pairing needs of a request: a trace of the backend comparison and a fact of the data comparison both have it. */
export interface Pairable {
  method: string;
  /** Without the query. */
  path: string;
}

/** Differing segments of a base and a branch template that are one id per version (ids.ts). */
function mergeTemplates(a: string[], b: string[]): string[] | null {
  if (a.length !== b.length) return null;
  const out: string[] = [];
  let differing = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? "";
    const y = b[i] ?? "";
    if (x === y) out.push(x);
    else if (isPerVersionId(x, y)) {
      out.push(":id");
      differing++;
    } else return null;
  }
  return differing ? out : null;
}

const STATIC_EXT =
  /\.(?:m?[jt]sx?|cjs|vue|svelte|s?css|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|otf|eot|mp4|webm|wasm)$/i;
const FRAMEWORK_PREFIX = [
  "/_next/",
  "/@vite",
  "/@fs/",
  "/@id/",
  "/@react-refresh",
  "/node_modules/",
  "/__",
];

/** Static assets and dev-server internals differ between versions for reasons nobody reviews. */
export function isNoise(t: { path: string }): boolean {
  return STATIC_EXT.test(t.path) || FRAMEWORK_PREFIX.some((p) => t.path.startsWith(p));
}

/**
 * The one rule for «this answer is not JSON»: no shape, nothing the proxy left unread, and
 * not an answer that has no body by nature (HEAD, 204, 304). The backend's findings («response is no
 * longer JSON») and the data comparison's «why no value» both ask here.
 */
export function isNotJson(t: {
  value?: unknown;
  noValue?: string;
  shape: string | null;
  method: string;
  status: number;
}): boolean {
  if (t.value !== undefined || t.noValue || t.shape !== null) return false;
  return !(t.method === "HEAD" || t.status === 204 || t.status === 304);
}

/**
 * Whether a status is a code the server chose for the request: not the 304 (the browser's cache
 * answered, as it may for one version and not the other) and not the 499 (the client gave up before any header — the
 * proxy's own word, the server said nothing). The comparison of codes and the noise of base's codes ask here.
 */
export const isServerCode = (status: number): boolean => status !== 304 && status !== 499;

type Answered = { shape: string | null; status: number; method: string; noValue?: string };

/** A request of the app's data: a JSON answer, an error, anything but a GET. */
export const isDataRequest = (t: Answered): boolean =>
  t.shape !== null || t.noValue === "too-large" || t.status >= 400 || t.method !== "GET";

/** A data request, or one whose JSON answer was cut off or not decoded (`unread`): it has a shape, only not one we know. */
export const isDataAnswer = (t: Answered): boolean => isDataRequest(t) || t.noValue !== undefined;

/** The client gave up before any header, and nothing was to change: nobody's answer (`isServerCode`). */
export const isGivenUp = (t: Answered): boolean => t.status === 499 && isSafeMethod(t.method);

/** A data request worth reporting when it exists in one version only. */
export const isLoneRequest = (t: Answered): boolean => isDataRequest(t) && !isGivenUp(t);

/**
 * The two lists of methods, read the same way (any case: `fetch` leaves a `patch` as written). Neither is the other's
 * opposite: TRACE, CONNECT, a router's `all` or `use` are not safe and not a write.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const WRITING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Methods that ask, not change (RFC 9110, «safe»). */
export const isSafeMethod = (method: string): boolean => SAFE_METHODS.has(method.toUpperCase());

/**
 * A request that asks the server to change something. Two of them to one address in an action are
 * two changes, not one fetch read twice.
 */
export const isWritingMethod = (method: string): boolean =>
  WRITING_METHODS.has(method.toUpperCase());

/**
 * A write that went through: a writing method answered under 400 — an error wrote
 * nothing, a 304 or a 499 is no answer. What «Writes» counts per action (`backend/compare.ts`) and what the data comparison counts
 * per document (`data/facts.ts`, `RequestFact.sent`) are one rule.
 */
export const isSentWrite = (r: { method: string; status: number }): boolean =>
  isWritingMethod(r.method) && r.status < 400;

/** A request's name across the versions: its method and path template («GET /api/projects/:id»). */
export const requestKey = (g: { method: string; template: string }): string =>
  `${g.method} ${g.template}`;

/**
 * A request's name from its own path: the key of the group `pairRequests` puts it in (the noise book, the marks and the
 * session's memory name requests so).
 */
export const requestName = (t: { method: string; path: string }): string =>
  requestKey({ method: t.method, template: templateSegments(t.path).join("/") });

export interface Group<T extends Pairable = Pairable> {
  method: string;
  template: string;
  base: T[];
  branch: T[];
}

/** Requests of two versions grouped by method and path template; static assets and dev-server noise left out. */
export function pairRequests<T extends Pairable>(base: T[], branch: T[]): Group<T>[] {
  type Bucket = { method: string; segs: string[]; traces: T[] };
  const bucket = (traces: T[]) => {
    const m = new Map<string, Bucket>();
    for (const t of traces) {
      if (isNoise(t)) continue;
      const segs = templateSegments(t.path);
      const key = requestName(t);
      const b = m.get(key) ?? { method: t.method, segs, traces: [] };
      b.traces.push(t);
      m.set(key, b);
    }
    return m;
  };
  const a = bucket(base);
  const b = bucket(branch);
  const groups = new Map<string, Group<T>>();
  const group = (method: string, template: string) => {
    const key = requestKey({ method, template });
    const g = groups.get(key) ?? { method, template, base: [], branch: [] };
    groups.set(key, g);
    return g;
  };
  const rest = new Map(b);
  const lonely: Bucket[] = [];
  for (const [key, x] of a) {
    const y = rest.get(key);
    if (!y) {
      lonely.push(x);
      continue;
    }
    rest.delete(key);
    const g = group(x.method, x.segs.join("/"));
    g.base.push(...x.traces);
    g.branch.push(...y.traces);
  }
  // No identical template: the same request with a generated id that differs per version?
  for (const x of lonely) {
    let merged: string[] | null = null;
    let partner: string | undefined;
    for (const [k2, y2] of rest) {
      if (y2.method !== x.method) continue;
      merged = mergeTemplates(x.segs, y2.segs);
      if (merged) {
        partner = k2;
        break;
      }
    }
    const g = group(x.method, (merged ?? x.segs).join("/"));
    g.base.push(...x.traces);
    if (partner) {
      g.branch.push(...(rest.get(partner)?.traces ?? []));
      rest.delete(partner);
    }
  }
  for (const y of rest.values()) group(y.method, y.segs.join("/")).branch.push(...y.traces);
  return [...groups.values()];
}
