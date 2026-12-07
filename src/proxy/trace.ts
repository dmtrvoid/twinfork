// The standing trace of a version's proxies: a small ring of the last
// events that say who started a page load and how a socket ended — a document request with its
// cache headers, an upgrade with its protocol, the end of every socket (who closed first, and why),
// the dev server's messages over the HMR socket, a 502 with its error. Always on, cheap (only these
// rare events are written, one short line each), bounded (the oldest line makes room), and read as
// text beside the services' logs when a tutorial step goes red.
//
// How to read it (frames reloading): `cache-control: max-age=0` on a
// document is the Vite client's `location.reload()` (a `vite-ping` upgrade or a `full-reload` message
// before it); no `cache-control` — a new iframe of the portal (after its `/view`); `no-cache` on both
// frames — the portal page itself reloaded.
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

/** Real reason of a failed connection; an AggregateError (dual-stack) has an empty message. */
export function describeError(e: unknown): string {
  const err = e as NodeJS.ErrnoException & { errors?: Error[] };
  const inner = [
    ...new Set((err.errors ?? []).map((x) => x.message || (x as NodeJS.ErrnoException).code)),
  ];
  const own = err.message || err.code || String(e);
  const code = err.code && !own.includes(err.code) ? `${err.code}: ` : "";
  return inner.length && !err.message ? `${code}${inner.join("; ")}` : `${code}${own}`;
}

/** How many events a version keeps; a longer story is not what this is for. */
export const TRACE_EVENTS = 500;

/** One line is clipped here: a message of the dev server or an error text is not kept whole. */
const LINE_MAX = 400;

/** A field of an event, `name=value`; a missing value leaves the name out. */
export type Field = [name: string, value: string | number | boolean | undefined];

/** The text of fields: `a=1 b="two words"`. */
export function fieldsText(fields: Field[]): string {
  return fields
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${/^[^\s"]*$/.test(String(v)) ? v : JSON.stringify(String(v))}`)
    .join(" ");
}

/** The last events of one version of a pair, shared by its proxies; oldest first. */
export class TraceRing {
  private events: Array<{ at: number; text: string }> = [];

  constructor(
    private readonly max = TRACE_EVENTS,
    private readonly now: () => number = Date.now,
  ) {}

  add(text: string): void {
    this.events.push({
      at: this.now(),
      text: text.length > LINE_MAX ? text.slice(0, LINE_MAX) : text,
    });
    if (this.events.length > this.max) this.events.shift();
  }

  /** One line per event: the moment (ISO, ms) and the text. */
  lines(): string[] {
    return this.events.map((e) => `${new Date(e.at).toISOString()} ${e.text}`);
  }
}

/** Writes an event of one proxy (its service is in front of the kind). */
export type Note = (kind: string, ...fields: Field[]) => void;

export const noteTo =
  (ring: TraceRing, service: string): Note =>
  (kind, ...fields) =>
    ring.add(`${service} ${kind} ${fieldsText(fields)}`.trimEnd());

/** Who ended a socket first. */
export type Ender = "browser" | "dev-server" | "proxy";

/** A dev-server message that is not worth a line: Vite's greeting and its keep-alive. */
const QUIET_MESSAGES = new Set(["ping", "connected"]);

/** Frames of one chunk are read only up to here: an HMR message is short, a busy socket is not ours. */
const MAX_CHUNK = 4096;

/** The `type` of each JSON message in a chunk of the dev server's frames (they are not masked). */
export function messageTypes(chunk: Buffer): string[] {
  if (chunk.length > MAX_CHUNK) return [];
  const text = chunk.toString("latin1");
  return [...text.matchAll(/"type":"([a-z-]+)"/g)]
    .map((m) => m[1] ?? "")
    .filter((t) => t && !QUIET_MESSAGES.has(t));
}

/** The JSON of a frame as plain printable text, clipped: what a `full-reload` was about (its path). */
function payloadText(chunk: Buffer): string {
  const text = chunk.toString("latin1");
  return text
    .slice(Math.max(0, text.indexOf("{")))
    .replace(/[^\x20-\x7e]/g, "")
    .slice(0, 200);
}

/** The request an upgrade makes to the dev server (a `ClientRequest`): what the trace listens to. */
export interface UpgradeRequest {
  on(event: "upgrade", listener: (res: unknown, up: Duplex) => void): unknown;
  on(event: "error", listener: (e: Error) => void): unknown;
}

let serial = 0;

/**
 * One upgraded socket, from the browser's request to its end. The end is told once, by whoever came
 * first: the browser (it sent FIN or reset), the dev server (its side ended) or the proxy (it closed,
 * or the upgrade to the server failed).
 */
export class SocketLife {
  readonly id = (++serial).toString(36);
  private ended = false;
  private readonly opened = Date.now();
  private readonly hmr: boolean;

  constructor(
    private readonly note: Note,
    req: Pick<IncomingMessage, "headers" | "url">,
    client: Duplex,
    private readonly gone: (life: SocketLife) => void,
  ) {
    const protocol = String(req.headers["sec-websocket-protocol"] ?? "");
    this.hmr = protocol.includes("vite-hmr");
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    note("ws-open", ["id", this.id], ["path", path], ["protocol", protocol || undefined]);
    client.on("end", () => this.end("browser", "fin"));
    client.on("error", (e) =>
      this.end("browser", `error ${(e as NodeJS.ErrnoException).code ?? e.message}`),
    );
    client.on("close", () => this.end("browser", "closed"));
  }

  /** The request to the dev server exists: its answer (101) and its sockets are heard from now on. */
  toServer(proxyReq: UpgradeRequest): void {
    proxyReq.on("upgrade", (_res, up) => {
      this.note("ws-up", ["id", this.id]);
      // A `data` listener put on the socket now would start it flowing before the proxy has piped it
      // to the browser, and the bytes that came with the 101 (`head`) would go to this listener alone.
      // One tick later the pipe is there, and the bytes reach both.
      process.nextTick(() => up.on("data", (chunk: Buffer) => this.heard(chunk)));
      up.on("end", () => this.end("dev-server", "fin"));
      up.on("error", (e) =>
        this.end("dev-server", `error ${(e as NodeJS.ErrnoException).code ?? e.message}`),
      );
      up.on("close", () => this.end("dev-server", "closed"));
    });
    proxyReq.on("error", (e) =>
      this.end("proxy", `request to the dev server failed: ${describeError(e)}`),
    );
  }

  /** What the dev server said: its messages (other than the quiet ones) and its close frame. */
  private heard(chunk: Buffer): void {
    if (chunk.length >= 2 && ((chunk[0] ?? 0) & 0x0f) === 0x8) {
      const code = chunk.length >= 4 ? chunk.readUInt16BE(2) : undefined;
      this.note("ws-close-frame", ["id", this.id], ["code", code]);
      return;
    }
    if (!this.hmr) return;
    for (const type of messageTypes(chunk)) {
      const detail = type === "full-reload" || type === "error" ? payloadText(chunk) : undefined;
      this.note("ws-message", ["id", this.id], ["type", type], ["frame", detail]);
    }
  }

  end(by: Ender, how: string): void {
    if (this.ended) return;
    this.ended = true;
    this.note(
      "ws-end",
      ["id", this.id],
      ["by", by],
      ["how", how],
      ["lived-ms", Date.now() - this.opened],
    );
    this.gone(this);
  }
}
