// The ports of the keeper's pairs: what each version holds — its Postgres, each service,
// each service's proxy — read as one list (`versionPorts`), handed out, checked and let go here, one
// change at a time: the runs of two versions never hand out the same port. A port is the pair's from
// its making to its removal, the same across stops, new rounds and restarts of the keeper; only one
// another process took meanwhile is replaced, and the replacement says so in a line for the journal.
import { adoptPorts, allocatePorts, claimPort, quarantinePorts, releasePorts } from "../ports.js";
import { REMOVED_PROXY_QUARANTINE_MS } from "../text/rules.js";
import {
  type HeldPort,
  type Pair,
  type PortSlot,
  pairPorts,
  SIDES,
  type Side,
  type SideState,
  versionPorts,
} from "../types.js";

/** What the journal calls the holder of a port. */
export const portName = (slot: PortSlot): string =>
  slot.role === "postgres" ? "Postgres" : slot.role === "proxy" ? `proxy ${slot.name}` : slot.name;

/** A port another process took, replaced: what held it, the new port, the journal's line. */
export interface Moved {
  slot: HeldPort;
  to: number;
  line: string;
}

/** The ports of a new version, before it has any other state; its proxies' origins are new to it (`clearSite`). */
export type FreshPorts = Pick<SideState, "dbPort" | "ports" | "proxyPorts" | "clearSite">;

/**
 * The proxy of `service` got a port it did not hold — handed out, or put in
 * place of a taken one. Another version, of another review, may have had that origin (a removed review's proxy ports
 * go back to the machine after REMOVED_PROXY_QUARANTINE_MS), and the browser keeps its storage by origin: the first
 * page through the proxy clears it (`PairManager.clearSite`).
 */
function newOrigin(st: Pick<SideState, "clearSite">, service: string) {
  if (!st.clearSite?.includes(service)) st.clearSite = [...(st.clearSite ?? []), service];
}

/** The slots a version of a project with these services holds: Postgres, each service, each proxy. */
const slotsOf = (services: string[]): PortSlot[] => [
  { role: "postgres" },
  ...services.map((name) => ({ role: "service" as const, name })),
  ...services.map((name) => ({ role: "proxy" as const, name })),
];

const portOf = (st: FreshPorts, slot: PortSlot): number | undefined =>
  slot.role === "postgres"
    ? st.dbPort
    : (slot.role === "service" ? st.ports : st.proxyPorts)?.[slot.name];

function put(st: FreshPorts, slot: PortSlot, port: number) {
  if (slot.role === "postgres") st.dbPort = port;
  else if (slot.role === "service") st.ports[slot.name] = port;
  else {
    st.proxyPorts ??= {};
    st.proxyPorts[slot.name] = port;
    newOrigin(st, slot.name);
  }
}

export class PairPorts {
  private tail: Promise<unknown> = Promise.resolve();

  /** `pairs` — the pairs whose ports are taken: every pair the keeper holds, stopped ones too. */
  constructor(private readonly pairs: () => Pair[]) {}

  /** One change at a time. */
  private turn<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.tail.then(fn);
    this.tail = next.catch(() => {});
    return next;
  }

  private taken = () => this.pairs().flatMap(pairPorts);

  /** Ports of the two versions of a new pair. */
  fresh(services: string[]): Promise<Record<Side, FreshPorts>> {
    return this.turn(async () => {
      const slots = slotsOf(services);
      const ports = await allocatePorts(SIDES.length * slots.length, this.taken());
      const side = (n: number): FreshPorts => {
        const st: FreshPorts = { dbPort: 0, ports: {}, proxyPorts: {} };
        for (const [i, slot] of slots.entries())
          put(st, slot, ports[n * slots.length + i] as number);
        return st;
      };
      return { base: side(0), branch: side(1) };
    });
  }

  /**
   * Ports for what the pair's versions lack for `services` — a service added to the config after
   * the pair was made, a pair saved before its proxies had ports. True when any was given.
   */
  fill(pair: Pair, services: string[]): Promise<boolean> {
    return this.turn(async () => {
      const missing: Array<{ st: SideState; slot: PortSlot }> = [];
      for (const s of SIDES) {
        const st = pair.sides[s];
        for (const slot of slotsOf(services))
          if (portOf(st, slot) === undefined) missing.push({ st, slot });
      }
      if (!missing.length) return false;
      const fresh = await allocatePorts(missing.length, this.taken());
      for (const [i, { st, slot }] of missing.entries()) put(st, slot, fresh[i] as number);
      return true;
    });
  }

  /**
   * The ports of the slots `which` of the version — as they are when this change's turn comes —
   * kept for this keeper; one another process holds now (a listener at any loopback address,
   * another keeper's reservation) is replaced by a fresh one, and let go. Ports our own live
   * processes hold are the caller's to leave out.
   */
  claim(st: SideState, which: PortSlot[]): Promise<Moved[]> {
    return this.turn(async () => {
      const moved: Moved[] = [];
      for (const slot of which) {
        const port = portOf(st, slot);
        if (port === undefined || (await claimPort(port))) continue;
        const [to] = (await allocatePorts(1, this.taken())) as [number];
        releasePorts([port]);
        put(st, slot, to);
        const line = `port ${port} is taken by another process — ${portName(slot)} is now on :${to}`;
        moved.push({ slot: { ...slot, port }, to, line });
      }
      return moved;
    });
  }

  /** The machine knows these pairs' ports are this keeper's (again); ones another keeper holds stay its. */
  adopt(pairs: Pair[]) {
    adoptPorts(pairs.flatMap(pairPorts));
  }

  /**
   * A removed pair's ports go back to the machine; its proxy ports — where a screen left open on it
   * may still point — only after REMOVED_PROXY_QUARANTINE_MS.
   */
  release(pair: Pair) {
    const held = SIDES.flatMap((s) => versionPorts(pair.sides[s]));
    releasePorts(held.filter((h) => h.role !== "proxy").map((h) => h.port));
    quarantinePorts(
      held.filter((h) => h.role === "proxy").map((h) => h.port),
      REMOVED_PROXY_QUARANTINE_MS,
    );
  }
}
