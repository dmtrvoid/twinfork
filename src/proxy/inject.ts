// Where the agent goes into a page, and the page passing through on its way to the browser. The one
// place that knows the spot: the proxy inserts there, and the policies of `<meta>` tags in front of
// it (csp.ts) are read from the text this module says stands before it.
//
// A page is held until it ends — then it goes out whole, with its length, as before — but not
// without a limit: a page larger than MAX_HTML_HELD, or one whose head is complete
// and whose rest is still coming after HTML_WAIT_MS (streaming SSR: the shell now, the suspended
// parts later), goes out with the agent in what came so far, and the rest flows as it comes.
// Strings are latin1, which round-trips any byte sequence (the charset is unknown).
import { Transform, type TransformCallback } from "node:stream";
import { HTML_WAIT_MS, MAX_HTML_HELD } from "../text/rules.js";

const HEAD_END = /<\/head\s*>/i;

/**
 * The agent's place: the end of `<head>` (just before `</head>`), else right after `<head ...>`,
 * else after `<html ...>`, else at the start — after a leading doctype, since anything before it
 * switches the page to quirks mode. The end of <head>: frameworks that hydrate <head> (Next) match
 * their own first inline scripts by position — ours in front of them breaks hydration; at the end it
 * still runs before any deferred or module script of the app.
 */
export function insertionPoint(html: string): number {
  const close = HEAD_END.exec(html);
  if (close) return close.index;
  const spot =
    /<head(?=[\s/>])[^>]*>/i.exec(html) ??
    /<html(?=[\s/>])[^>]*>/i.exec(html) ??
    /^\s*<!doctype[^>]*>/i.exec(html);
  return spot ? spot.index + spot[0].length : 0;
}

/** What stands in front of the agent in `html`. */
export const beforeAgent = (html: string) => html.slice(0, insertionPoint(html));

/** `snippet` in its place in a whole page. */
export function injectIntoHtml(html: string, snippet: string): string {
  const at = insertionPoint(html);
  return html.slice(0, at) + snippet + html.slice(at);
}

export interface Injection {
  /** The snippet for this page, given the text in front of its place; asked once. */
  snippet(before: string): string;
  /**
   * The page goes out now, right after `snippet`: its length when it came whole, undefined when the
   * rest is still coming.
   */
  open(length: number | undefined): void;
}

/** A page on its way to the browser, the agent put in (see the module's head for when). */
export class AgentInjection extends Transform {
  private held: Buffer[] = [];
  private size = 0;
  private late = false;
  private done = false;
  private readonly timer: NodeJS.Timeout;
  private readonly how: Injection;

  constructor(how: Injection) {
    super();
    this.how = how;
    this.timer = setTimeout(() => {
      this.late = true;
      try {
        if (!this.done && this.headComplete()) this.release(false);
      } catch (e) {
        this.destroy(e as Error);
      }
    }, HTML_WAIT_MS);
    this.timer.unref();
  }

  private text(): string {
    return Buffer.concat(this.held).toString("latin1");
  }

  private headComplete(): boolean {
    return HEAD_END.test(this.text());
  }

  private release(whole: boolean) {
    clearTimeout(this.timer);
    this.done = true;
    const html = this.text();
    this.held = [];
    const at = insertionPoint(html);
    const body = Buffer.from(
      html.slice(0, at) + this.how.snippet(html.slice(0, at)) + html.slice(at),
      "latin1",
    );
    this.how.open(whole ? body.length : undefined);
    this.push(body);
  }

  override _transform(chunk: Buffer, _enc: BufferEncoding, done: TransformCallback) {
    if (this.done) return done(null, chunk);
    this.held.push(chunk);
    this.size += chunk.length;
    try {
      if (this.size >= MAX_HTML_HELD || (this.late && this.headComplete())) this.release(false);
      done();
    } catch (e) {
      done(e as Error);
    }
  }

  override _flush(done: TransformCallback) {
    try {
      if (!this.done) this.release(true);
      done();
    } catch (e) {
      done(e as Error);
    }
  }

  override _destroy(err: Error | null, done: (error?: Error | null) => void) {
    clearTimeout(this.timer);
    done(err);
  }
}
