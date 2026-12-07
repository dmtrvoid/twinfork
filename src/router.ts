// The portal's one HTTP policy: a route table (method + path pattern → handler), JSON
// replies, bounded JSON bodies and the way an error becomes a status. Everything that
// answers over HTTP — pairs, scenarios, replays — goes through it, so there is a single
// place for «what does a bad body or a thrown error look like».
import type { IncomingMessage, ServerResponse } from "node:http";
import { StringDecoder } from "node:string_decoder";
import { HttpError } from "./http-error.js";
import type { Pair } from "./types.js";

/** The status an error answers with: an HttpError's own, any other error is a 500. */
export const statusOf = (e: unknown): number => (e instanceof HttpError ? e.status : 500);

export function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

/** Largest request body the portal reads. */
export const BODY_MAX = 2_000_000;

/** The JSON body of a request; `{}` when empty. A body too big or not JSON is a 413 / 400. */
export async function readJson(req: IncomingMessage): Promise<unknown> {
  let text = "";
  // One decoder over the chunks: a letter of several bytes may be cut between two of them.
  const utf8 = new StringDecoder("utf8");
  for await (const chunk of req) {
    text += utf8.write(chunk);
    if (text.length > BODY_MAX) throw new HttpError(413, "File too large");
  }
  text += utf8.end();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new HttpError(400, `Not JSON: ${(e as Error).message}`);
  }
}

/** The answer for a path that exists under other methods only. */
export const notAllowed = (res: ServerResponse) => send(res, 405, { error: "method not allowed" });

/** The answer for a thrown error: its own status, else 500. */
export function sendError(res: ServerResponse, e: unknown) {
  if (res.headersSent) {
    res.end();
    return;
  }
  const code = e instanceof HttpError ? e.code : undefined;
  send(res, statusOf(e), { error: (e as Error).message, ...(code && { code }) });
}

/** What a handler gets: the request, the response, the query and the `:params` of its path. */
export interface RequestCtx {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  params: Record<string, string>;
}

/** A route with `:hash` in its path: the dispatcher has found the pair (or answered 404). */
export interface PairCtx extends RequestCtx {
  pair: Pair;
}

export interface Route<C = RequestCtx> {
  method: string;
  /** `/api/pairs/:hash/view` — `:name` takes one segment, a trailing `*` the rest. */
  path: string;
  // A method, not a property: its parameter is compared bivariantly, so a Route<PairCtx>
  // sits in a table of RequestCtx routes (the dispatcher fills `pair` for `:hash` paths).
  handler(ctx: C): Promise<void> | void;
}

/**
 * What a path fits: its row, or `route: null` when the path is there under other methods only
 * (the dispatcher answers 405). `params` are the path's `:name`s either way, so a 405 on a
 * pair's path still checks the pair first.
 */
export interface Matched<C> {
  route: Route<C> | null;
  params: Record<string, string>;
}

export const segments = (path: string) => path.split("/").filter(Boolean);

function matchSegments(pattern: string[], parts: string[]): Record<string, string> | null {
  const params: Record<string, string> = {};
  for (const [n, p] of pattern.entries()) {
    if (p === "*") return params;
    const part = parts[n];
    if (part === undefined) return null;
    if (p.startsWith(":")) params[p.slice(1)] = part;
    else if (p !== part) return null;
  }
  return pattern.length === parts.length ? params : null;
}

/** Routes are tried in the order they were added; the first that fits wins. */
export class RouteTable<C = RequestCtx> {
  private routes: Route<C>[] = [];

  add(...routes: Route<C>[]): this {
    this.routes.push(...routes);
    return this;
  }

  /** The first row that fits method and path; else a row of another method; else null. */
  match(method: string, pathname: string): Matched<C> | null {
    const parts = segments(pathname);
    let otherMethod: Matched<C> | null = null;
    for (const route of this.routes) {
      const params = matchSegments(segments(route.path), parts);
      if (!params) continue;
      if (route.method === method) return { route, params };
      otherMethod ??= { route: null, params };
    }
    return otherMethod;
  }
}
