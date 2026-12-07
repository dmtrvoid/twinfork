// Ports come from a high range no dev tool defaults to, so the user's own instance can
// always start on its usual ports (3000, 5173, 8080, 5432 …) while a review is running.
//
// The range is shared by everything Twinfork on the machine: the tutorial, the playground, tests,
// the reviews of other repositories — each with a keeper of its own:
// - a port is free only when nothing holds it at any address `localhost` may reach (127.0.0.1, ::1)
//   nor at a wildcard (`node server.js` listens on `*`);
// - a port handed out is reserved for the machine, not only for this process: a file
//   `~/.cache/twinfork/ports/<port>` names its keeper (pid and start), until the keeper is gone;
// - our own servers listen at both loopback addresses: Chrome and Node try ::1 first, and a
//   stranger there would get the visitors of `localhost`.
// In tests every file (and the keepers it starts) gets a range of its own, TWINFORK_TEST_PORTS (scripts/test-run.ts):
// two `npm test` side by side, and two files of one run, never hand out the same port. Unset — the person's CLI and
// keeper — the range is the one below.
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import getPort, { portNumbers } from "get-port";
import { type Holder, isSelf, parseHolder, selfHolder, stillOurs, take } from "./lockfile.js";
import { PORT_RANGE } from "./port-range.js";
import { cacheRoot } from "./state.js";

const RANGE = PORT_RANGE;

/** The range ports are handed out of: the person's, or the test file's. */
function range(): { from: number; to: number } {
  const m = /^(\d+)-(\d+)$/.exec(process.env.TWINFORK_TEST_PORTS ?? "");
  return m ? { from: Number(m[1]), to: Number(m[2]) } : RANGE;
}

/** Every address a process on this machine can hold a port by, for `localhost`. */
const HOSTS = ["127.0.0.1", "::1", "0.0.0.0", "::"];

function bindable(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.unref();
    probe.once("error", (e: NodeJS.ErrnoException) =>
      // EADDRNOTAVAIL, EAFNOSUPPORT: no such address here (no IPv6) — nobody can hold it there.
      resolve(e.code !== "EADDRINUSE" && e.code !== "EACCES"),
    );
    probe.listen({ port, host, exclusive: true }, () => probe.close(() => resolve(true)));
  });
}

/** Nothing listens on `port` at any loopback address or wildcard. */
export async function portFree(port: number): Promise<boolean> {
  for (const host of HOSTS) if (!(await bindable(port, host))) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Reservations for the machine
// ---------------------------------------------------------------------------

const folder = () => join(cacheRoot(), "ports");
const fileOf = (port: number) => join(folder(), String(port));

/** Reservation files this process published: they go when it exits. */
const mine = new Set<string>();
let tidyOnExit = false;
function remember(file: string) {
  mine.add(file);
  if (tidyOnExit) return;
  tidyOnExit = true;
  process.on("exit", () => {
    for (const f of mine) rmSync(f, { force: true });
  });
}

/**
 * Reserve `port` for this process on the whole machine; false — another live process has it. A
 * reservation of a keeper that is gone (or a file that is not one) is swept at once; one of this
 * process already is its own.
 */
function reserve(port: number): boolean {
  mkdirSync(folder(), { recursive: true });
  const file = fileOf(port);
  if (take(file, selfHolder(), { mine: "retake" }) !== "taken") return false;
  remember(file);
  return true;
}

/** Ports other live processes reserved: skipped without asking the network. */
function reservedElsewhere(): number[] {
  let names: string[];
  try {
    names = readdirSync(folder());
  } catch {
    return [];
  }
  const live = new Map<string, boolean>();
  const out: number[] = [];
  for (const name of names) {
    const port = Number(name);
    if (!Number.isInteger(port)) continue;
    let holder: Holder | null;
    try {
      holder = parseHolder(readFileSync(join(folder(), name), "utf8"));
    } catch {
      continue;
    }
    if (!holder || isSelf(holder)) continue;
    const key = `${holder.pid} ${holder.started}`;
    if (!live.has(key)) live.set(key, stillOurs(holder.pid, holder.started));
    if (live.get(key)) out.push(port);
  }
  return out;
}

/** This process no longer needs the ports: other keepers may have them. */
export function releasePorts(ports: Iterable<number>) {
  for (const port of ports) {
    const file = fileOf(port);
    if (!mine.delete(file)) continue;
    rmSync(file, { force: true });
  }
}

/** Ports let go into quarantine: still reserved for the machine, and handed to nobody here. */
const quarantined = new Map<number, NodeJS.Timeout>();

/**
 * This process no longer needs the ports, but nobody else may have them for `ms` yet (a
 * removed pair's proxy ports, where a screen left open may still point). The machine's reservation
 * stays — other keepers skip them — and this process's own allocations skip them too; after `ms`
 * they are released as by `releasePorts`.
 */
export function quarantinePorts(ports: Iterable<number>, ms: number) {
  for (const port of ports) {
    clearTimeout(quarantined.get(port));
    const timer = setTimeout(() => {
      quarantined.delete(port);
      releasePorts([port]);
    }, ms);
    timer.unref(); // the reservation files go with the process anyway (`remember`)
    quarantined.set(port, timer);
  }
}

/**
 * Keep `port` for this process: free at every address and reserved for it now. False — it is
 * taken (a process listens on it, or another keeper reserved it).
 */
export async function claimPort(port: number): Promise<boolean> {
  if (!(await portFree(port))) return false;
  return reserve(port);
}

/** Reserve ports this process already uses (a keeper taking its pairs over); taken ones are left. */
export function adoptPorts(ports: Iterable<number>) {
  for (const port of ports) reserve(port);
}

/** `count` free ports, skipping `taken` (ports recorded by other pairs, even stopped ones). */
export async function allocatePorts(count: number, taken: Iterable<number>): Promise<number[]> {
  const { from, to } = range();
  const exclude = new Set([...taken, ...reservedElsewhere(), ...quarantined.keys()]);
  const ports: number[] = [];
  while (ports.length < count) {
    // get-port checks every address of the machine and locks what it hands out in this process.
    const port = await getPort({ port: portNumbers(from, to), exclude: [...exclude] });
    if (port < from || port > to) throw new Error(`no free port left in ${from}-${to}`);
    exclude.add(port);
    if (reserve(port)) ports.push(port);
  }
  return ports;
}

// ---------------------------------------------------------------------------
// Listening
// ---------------------------------------------------------------------------

export interface Listening {
  port: number;
  /** Stop taking connections at both addresses; resolves when the server has closed. */
  close(): Promise<void>;
}

function listenAt(server: net.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

/**
 * `server` on `port` at 127.0.0.1 and ::1 — where `localhost` leads, whichever family is tried
 * first — and nowhere else (never a wildcard). A stranger on `*:<port>` gets
 * none of its visitors: the exact address wins. Port 0 — any port free at both. Rejects with
 * EADDRINUSE when either address is taken, listening nowhere.
 */
export async function listenLoopback(server: net.Server, port: number): Promise<Listening> {
  for (let attempt = 0; ; attempt++) {
    await listenAt(server, port, "127.0.0.1");
    const got = (server.address() as net.AddressInfo).port;
    // The connections of ::1 go to the same server: one handler, one set of sockets.
    const v6 = net.createServer({ noDelay: true }, (socket) => server.emit("connection", socket));
    try {
      await listenAt(v6, got, "::1");
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "EADDRINUSE") {
        await new Promise((r) => server.close(r));
        if (port === 0 && attempt < 5) continue;
        throw e;
      }
      // No IPv6 loopback on this machine: `localhost` cannot lead there either.
    }
    return {
      port: got,
      close: () =>
        new Promise<void>((resolve) => {
          if (v6.listening) v6.close();
          server.close(() => resolve());
        }),
    };
  }
}

/** `server` at both loopback addresses on a port from `from`–`to` free at both. */
export async function listenLoopbackIn(
  server: net.Server,
  from: number,
  to: number,
): Promise<Listening> {
  const tried: number[] = [];
  for (;;) {
    const port = await getPort({ port: portNumbers(from, to), exclude: tried });
    if (port < from || port > to) throw new Error(`no free port left in ${from}-${to}`);
    try {
      return await listenLoopback(server, port);
    } catch (e) {
      // another keeper starting at the same moment took it between the check and the listen
      if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e;
      tried.push(port);
    }
  }
}
