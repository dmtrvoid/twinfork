// Rule 3, enforced on the finished environment of a command: no value of it may lead to a
// Postgres other than this version's own. The project spells the user's instance in many
// shapes (a URL or a list of them, PGHOST + PGPORT apart, DB_HOST + DB_PORT, `host:port`, a libpq
// DSN, a JDBC URL, JSON with host and port); whatever is on this machine is turned to ours — with
// the user and password our server lets in —, whatever is somewhere else stops the step — Twinfork
// never edits the project, it says which variable leads out (rule 1).
//
// One pass finds the addresses (`findAddresses`: where each leads, how to point it at ours);
// two readers act on the list: `pinDatabaseAddresses` rewrites them when the config has a
// database, `refuseLocalPostgres` only looks when it has none.
import { type DatabaseKind, databaseWord, dbPart, kindPrefix } from "./envvars.js";
import { connectableHost, isThisMachine } from "./text/loopback.js";
import {
  formatConninfo,
  formatPgUrl,
  type Hostport,
  isLibpqString,
  isPostgresPort,
  parseConninfo,
  parseHostport,
  parsePgUrl,
  queryKey,
  queryValue,
  splitPgUrls,
  withCredentials,
} from "./text/pg-url.js";

/**
 * Why a step stopped: an address elsewhere (`foreign`); a host that is a variable reference no
 * one expanded (`reference`); a Postgres on this machine while the config has no `database` to
 * redirect it to (`no-database`); the same of an address that does not say whether it is a Postgres
 * (`unsure`).
 */
export type AddressProblem = "foreign" | "reference" | "no-database" | "unsure";

const FIX_IN_CONFIG =
  "Twinfork does not edit the project: set it to {{db.url}} in services.<name>.env of the config";

/** A half of an address (DB_HOST alone): both ways on, as lines of the config. `init` finds no such address, so it is not sent for. */
function unsureWords(name: string): string {
  const kind = `${dbPart(name)?.prefix ?? "DB_"}CONNECTION`;
  return `variable ${name} leads to a database on this machine and does not say which kind it is, and the config has no \`database\`: the step could work in the user's own database, not in a review one. Say which it is in .twinfork/config.yml. Postgres: \`database: { env: DATABASE_URL, url: "postgres://user@localhost:5432/<database name>" }\` — the review gets a server of its own, and this address leads to it. Another database: \`${kind}: mysql\` (or mariadb, mongodb, sqlserver, oracle) in services.<name>.env — Twinfork then runs no migrate and no seed in it, and the services get its address as it is. Twinfork does not edit the project`;
}

export class DatabaseAddressError extends Error {
  constructor(
    name: string,
    where: string,
    readonly problem: AddressProblem = "foreign",
  ) {
    super(
      problem === "unsure"
        ? unsureWords(name)
        : problem === "reference"
          ? `variable ${name} holds an unexpanded variable reference \${…} in the host of a Postgres address: Twinfork does not guess which host it leads to. ${FIX_IN_CONFIG} (or write the host and port into it), or remove it from the start environment`
          : problem === "no-database"
            ? `variable ${name} points to a Postgres on this machine, and the config has no \`database\`: run \`npx twinfork init\` or add it — without it the step would work in the user's database, not in a review one; with it, the review database's address is {{db.url}}. Twinfork does not edit the project`
            : `variable ${name} points to the user's database (${where}), not the review database. ${FIX_IN_CONFIG} (or make sure it is not needed), or remove it from the start environment`,
    );
  }
}

/** A variable reference left in a value: `${NAME}` or `$NAME` (the .env files are read as they are, nothing expands them). */
const REFERENCE = /\$\{|\$[A-Za-z_]/;

/** `postgres://…` is the one shape whose scheme says "Postgres" by itself. */
const DSN_NAME = /DSN|DATABASE|(^|_)DB(_|$)|(^|_)PG|POSTGRES|CONN/i;
/** The keys of a libpq string that say where it connects. */
const DSN_KEYS = new Set(["host", "hostaddr", "port", "service"]);

// This machine by name (an empty host — libpq: this machine —, a socket directory, any of its
// names): the one sheet, src/text/loopback.ts.

/** Where an address leads: this machine; elsewhere (`host:port`, said in the refusal); a host no one expanded. */
type Leads = "local" | "reference" | { foreign: string };

/**
 * Who the review database lets in (its own password, always). An address
 * pointed at it carries them: with the person's own credentials it would be turned away.
 */
export interface Credentials {
  user: string;
  password: string;
}

/** One Postgres address of an environment. */
interface Address {
  /** The variable a refusal names. */
  name: string;
  /** The address is the whole value of `name` (a URL, a libpq string), not a group of variables. */
  whole: boolean;
  leads: Leads;
  /**
   * The value is a Postgres on a host it names. Not so: a weak name (DB_HOST, MySQL has one too)
   * without a port beside it; a host left to libpq's defaults (PGPORT alone) or to a service file.
   */
  certain: boolean;
  /**
   * Not certain because half of it is not written: DB_HOST without a port, DB_PORT=5432 without a
   * host. It may be a Postgres, it may be MySQL.
   */
  half?: boolean;
  /** The values that point it at `ours` (with `auth`, when given), and the lines for the step journal. */
  pin(ours: number, auth?: Credentials): { values: Record<string, string>; notes: string[] };
}

function leadsOf(host: string, port?: number): Leads {
  if (REFERENCE.test(host)) return "reference";
  return isThisMachine(host) ? "local" : { foreign: `${host}${port ? `:${port}` : ""}` };
}

/** Of several hosts of one address, the first that is not this machine decides. */
const firstOff = (all: Leads[]): Leads => all.find((l) => l !== "local") ?? "local";

/**
 * libpq's `service=<name>` reads host, port, database and user from a service file
 * (pg_service.conf) for whatever the string does not spell. Like PGSERVICE (dropServiceFile),
 * the key goes and our address is spelled instead.
 */
const serviceNote = (name: string, ours: number) =>
  `taken from ${name}: its service key — the service file pg_service.conf sets the address the string does not spell, and Twinfork does not read it; the address is the review database's (port ${ours}); the database name and user of the service file are not carried over`;

/** A Postgres URL: its hosts, `?host=`/`?hostaddr=` lists included (libpq lets them override). */
function urlAddress(name: string, value: string): Address | undefined {
  const url = parsePgUrl(value);
  if (!url) return undefined;
  const hosts: (Hostport | undefined)[] = url.hosts.split(",").map(parseHostport);
  const kept: string[] = [];
  let service = false;
  for (const pair of url.query) {
    const key = queryKey(pair);
    if (key === "host" || key === "hostaddr") {
      for (const host of queryValue(pair).split(",")) hosts.push({ host });
    } else if (key === "service") service = true;
    else if (key !== "port") kept.push(pair);
  }
  const unparsed: Leads = REFERENCE.test(url.hosts) ? "reference" : { foreign: "URL not parsed" };
  return {
    name,
    whole: true,
    leads: firstOff(hosts.map((h) => (h ? leadsOf(h.host, h.port) : unparsed))),
    // `postgres:///app?service=prod`: the host is the service file's.
    certain: !service || hosts.some((h) => !h || h.host),
    pin: (ours, auth) => {
      const first = hosts.find((h) => h && connectableHost(h.host) === h.host);
      const pinned = { ...url, hosts: `${first?.host ?? "localhost"}:${ours}`, query: kept };
      return {
        values: {
          [name]: formatPgUrl(auth ? withCredentials(pinned, auth.user, auth.password) : pinned),
        },
        notes: service ? [serviceNote(name, ours)] : [],
      };
    },
  };
}

/** libpq spells an IPv6 address bare (`hostaddr=::1`); the sheet of this machine knows it in brackets. */
const bracketed = (host: string) =>
  host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;

/**
 * A host of a libpq string on this machine, as it may stay: a name or address a client connects to
 * as written; else `localhost` — for `hostaddr`, which takes only a numeric address, `127.0.0.1`.
 */
function connectableIn(key: string, host: string): string {
  if (connectableHost(bracketed(host)) === bracketed(host)) return host;
  return key === "hostaddr" ? "127.0.0.1" : "localhost";
}

/**
 * Several Postgres URLs in one value (`PG_URLS=postgres://…/a,postgres://…/b`): each one an address of
 * its own, so the first does not speak for the others; pointing one at ours rewrites its part only.
 */
function urlListAddresses(name: string, value: string): Address[] | undefined {
  const parts = splitPgUrls(value);
  if (!parts) return undefined;
  return parts.flatMap((part, i) => {
    const one = i % 2 === 0 ? urlAddress(name, part) : undefined;
    if (!one) return [];
    return [
      {
        ...one,
        pin: (ours: number, auth?: Credentials) => {
          const pinned = one.pin(ours, auth);
          parts[i] = pinned.values[name] ?? part;
          return { values: { [name]: parts.join("") }, notes: pinned.notes };
        },
      },
    ];
  });
}

/**
 * A port of a name that does not say Postgres by itself (DB_PORT, a JSON object's `port`) is one when
 * the person's Postgres or ours listens there (`ports`), or a Postgres does by convention.
 */
const postgresPort = (port: number, ports: number[]) =>
  ports.includes(port) || isPostgresPort(port);

/** The keys of a JSON connection object (node-postgres', knex's `connection`, TypeORM's, Sequelize's). */
const JSON_HOST_KEYS = ["host", "hostname", "server"];
/** …and the keys that name its driver: knex's `client`, Sequelize's `dialect`, TypeORM's `type`. */
const JSON_KIND_KEYS = ["client", "dialect", "type", "driver", "engine", "connection"];
/** A connection object without a port or a driver counts only beside a database name or a user. */
const JSON_DB_KEYS = ["database", "dbname", "user", "username"];

/**
 * A JSON value (`DATABASE_CONFIG={"host":"localhost","port":5432,…}`): every object in it with a host
 * or a port is an address, and so is every string in it that is a Postgres URL or a libpq string.
 * Another database's driver or port is left alone, as for DB_HOST + DB_PORT. Pointing one at ours
 * writes the JSON anew, the other keys as they were.
 */
function jsonAddresses(name: string, value: string, ports: number[]): Address[] {
  const text = value.trim();
  if (!text.startsWith("{") && !text.startsWith("[")) return [];
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return [];
  }
  const out: Address[] = [];
  // every pin changes `root` in place and gives the JSON as it is then: the pins add up
  const written = () => ({ [name]: JSON.stringify(root) });
  const walk = (node: unknown, depth: number): void => {
    if (depth > 8 || typeof node !== "object" || node === null) return;
    const o = node as Record<string, unknown>;
    for (const [key, v] of Object.entries(o)) {
      if (typeof v !== "string") {
        walk(v, depth + 1);
        continue;
      }
      const inner = urlAddress(name, v) ?? dsnAddress(name, v);
      if (!inner) continue;
      out.push({
        ...inner,
        pin: (ours, auth) => {
          const pinned = inner.pin(ours, auth);
          o[key] = pinned.values[name] ?? v;
          return { values: written(), notes: pinned.notes };
        },
      });
    }
    const object = jsonObjectAddress(name, o, ports);
    if (object) {
      out.push({
        ...object,
        pin: (ours, auth) => {
          object.repoint(ours, auth);
          return { values: written(), notes: [] };
        },
      });
    }
  };
  walk(root, 0);
  return out;
}

/** One object of a JSON value as an address: where it leads, and how to point the object itself at ours. */
function jsonObjectAddress(
  name: string,
  o: Record<string, unknown>,
  ports: number[],
): (Omit<Address, "pin"> & { repoint(ours: number, auth?: Credentials): void }) | undefined {
  const hostKey = JSON_HOST_KEYS.find((k) => typeof o[k] === "string");
  const host = hostKey ? (o[hostKey] as string) : "";
  const raw = o.port;
  const port =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && /^\d+$/.test(raw)
        ? Number(raw)
        : undefined;
  if (!hostKey && port === undefined) return undefined;
  const kind = JSON_KIND_KEYS.map((k) => o[k])
    .filter((v): v is string => typeof v === "string")
    .map(databaseWord)
    .find(Boolean);
  if (kind && kind !== "Postgres") return undefined;
  const plausible =
    kind === "Postgres" ||
    (port !== undefined
      ? postgresPort(port, ports)
      : DSN_NAME.test(name) && JSON_DB_KEYS.some((k) => k in o));
  if (!plausible) return undefined;
  return {
    name,
    whole: true,
    leads: leadsOf(host, port),
    certain: kind === "Postgres" || port !== undefined,
    repoint: (ours, auth) => {
      if (hostKey) o[hostKey] = connectableHost(host);
      o.port = typeof raw === "string" ? String(ours) : ours;
      if (!auth) return;
      const userKey = "username" in o && !("user" in o) ? "username" : "user";
      o[userKey] = auth.user;
      o.password = auth.password;
    },
  };
}

/**
 * A libpq `host=… port=… dbname=…` string: in a variable whose name says database, or one only libpq
 * could read whatever its name (`READ_REPLICA=host=… port=… dbname=…`; `inner`: the value of a `dbname`
 * of one — the name was said by the outer string).
 */
function dsnAddress(name: string, value: string, inner = false): Address | undefined {
  const pairs = parseConninfo(value);
  if (!pairs) return undefined;
  if (!inner && !DSN_NAME.test(name) && !isLibpqString(pairs)) return undefined;
  // `dbname` may hold a whole connection string or URL: libpq expands it (expand_dbname, as
  // `psql -d "…"` does), and its host is where the string leads too.
  const nested = new Map<number, Address>();
  pairs.forEach((p, i) => {
    const found =
      p.key === "dbname"
        ? (urlAddress(name, p.value) ?? dsnAddress(name, p.value, true))
        : undefined;
    if (found) nested.set(i, found);
  });
  if (!nested.size && !pairs.some((p) => DSN_KEYS.has(p.key))) return undefined;
  // libpq connects to hostaddr when it is given: both are where the string leads; each a list.
  const named = pairs
    .filter((p) => p.key === "host" || p.key === "hostaddr")
    .flatMap((p) => p.value.split(","));
  const service = pairs.some((p) => p.key === "service");
  const own = (named.length ? named : [""]).map((h) => leadsOf(h));
  /** A key of the string itself pointed at `port`. */
  const pinned = (key: string, v: string, port: number) =>
    key === "port"
      ? String(port)
      : key === "host" || key === "hostaddr"
        ? v
            .split(",")
            .map((h) => connectableIn(key, h))
            .join(",")
        : v;
  return {
    name,
    whole: true,
    leads: firstOff([...own, ...[...nested.values()].map((a) => a.leads)]),
    // `service=prod dbname=app`: the host is the service file's.
    certain: !service || named.length > 0 || [...nested.values()].some((a) => a.certain),
    pin: (port, auth) => {
      const notes: string[] = service ? [serviceNote(name, port)] : [];
      const out = pairs.flatMap(({ key, value: v }, i) => {
        if (key === "service" || (auth && (key === "user" || key === "password"))) return [];
        const inside = nested.get(i)?.pin(port, auth);
        if (inside) notes.push(...inside.notes);
        return [{ key, value: inside?.values[name] ?? pinned(key, v, port) }];
      });
      if (!out.some((p) => p.key === "port")) out.unshift({ key: "port", value: String(port) });
      if (auth)
        out.push({ key: "user", value: auth.user }, { key: "password", value: auth.password });
      return { values: { [name]: formatConninfo(out) }, notes };
    },
  };
}

/** The names of a group's credentials after its prefix: the first is set, the others only when there. */
const CREDENTIAL_NAMES = {
  user: ["USER", "USERNAME"],
  password: ["PASSWORD", "PASS", "PWD"],
} as const;

interface Group {
  hosts: string[];
  port?: string;
  strong: boolean;
  /** What the prefix's driver setting says (DB_CONNECTION=pgsql, DB_TYPE=mysql). */
  kind?: DatabaseKind;
}

/** Variables with one prefix (PGHOST + PGPORT, DB_HOST + DB_PORT): one address. */
function groupAddress(
  env: Record<string, string>,
  prefix: string,
  g: Group,
  ports: number[],
): Address | undefined {
  const parsed = g.hosts.map((n) => ({ name: n, at: parseHostport(env[n] ?? "") }));
  const given = g.port ? Number(env[g.port]) : Number.NaN;
  const embedded = parsed.find((p) => p.at?.port)?.at?.port;
  const port = Number.isInteger(given) && given > 0 ? given : embedded;
  // PG*/POSTGRES_* are always Postgres, and so is DB_* when its driver setting says so; a driver
  // setting of another database, or DB_PORT=3306 beside a Postgres, is not ours to touch. Without a
  // setting the port decides: the user's, ours, or one a Postgres listens on by convention (5433 of
  // a second cluster — the person's own Postgres too).
  if (g.kind && g.kind !== "Postgres") return undefined;
  const strong = g.strong || g.kind === "Postgres";
  if (!strong && !postgresPort(port ?? 5432, ports)) return undefined;
  const portName = g.port ?? `${prefix}PORT`;
  const off = parsed
    .map((p) => ({ name: p.name, leads: leadsOf(p.at?.host ?? env[p.name] ?? "", port) }))
    .find((p) => p.leads !== "local");
  return {
    name: off?.name ?? parsed[0]?.name ?? portName,
    whole: false,
    leads: off?.leads ?? "local",
    // PGPORT alone: libpq's host is this machine's socket — a Postgres for sure
    certain: strong || (parsed.length > 0 && port !== undefined),
    // An empty DB_HOST beside no port names nothing.
    half:
      !strong && (port === undefined ? parsed.some((p) => env[p.name]?.trim()) : !parsed.length),
    pin: (ours, auth) => {
      const values: Record<string, string> = {};
      // the credentials of the group: <prefix>USER and <prefix>PASSWORD (PGUSER, DB_PASSWORD), and
      // the other spellings the project already uses
      const credential = (names: readonly string[], value: string) =>
        names.forEach((n, i) => {
          if (i === 0 || env[prefix + n] !== undefined) values[prefix + n] = value;
        });
      if (auth) {
        credential(CREDENTIAL_NAMES.user, auth.user);
        credential(CREDENTIAL_NAMES.password, auth.password);
      }
      for (const p of parsed) {
        const host = connectableHost(p.at?.host ?? "");
        values[p.name] = p.at?.port ? `${host}:${ours}` : host;
      }
      if (g.port || !parsed.some((p) => p.at?.port)) values[portName] = String(ours);
      // Half of the address spelled — a port without a host (the driver's default host is this
      // machine), a host without a port (the default 5432): the pair's database is the other half,
      // and the step journal names the substitution.
      const at = `the review database (localhost:${ours})`;
      const notes: string[] = [];
      if (!parsed.length) {
        values[`${prefix}HOST`] = "localhost";
        notes.push(
          `${portName}=${env[portName]} without ${prefix}HOST — the driver's default host is this machine's own Postgres: ${prefix}HOST and ${portName} set to ${at}`,
        );
      } else if (port === undefined && !g.port) {
        notes.push(
          `${g.hosts.join(", ")} without ${portName} — the default port is this machine's own Postgres (5432): ${portName} set to ${at}`,
        );
      }
      return { values, notes };
    },
  };
}

/**
 * Every Postgres address of `env`. `ports`: where a Postgres of the user may listen (5432, the
 * user's ports, ours — besides the conventional ones, isPostgresPort), so that a variable named
 * DB_PORT (MySQL has one too) counts only when it is plausibly Postgres; a driver setting
 * (DB_CONNECTION) settles it either way. URLs, lists of URLs, libpq strings and JSON first, in the
 * order of `env`, then the groups.
 */
function findAddresses(env: Record<string, string>, ports: number[]): Address[] {
  const out: Address[] = [];
  const groups = new Map<string, Group>();
  const kinds = new Map<string, DatabaseKind | undefined>();
  for (const [name, value] of Object.entries(env)) {
    const part = dbPart(name);
    if (part) {
      const g = groups.get(part.prefix) ?? { hosts: [], strong: false };
      if (part.part === "port") g.port = name;
      else g.hosts.push(name);
      g.strong ||= part.strong;
      groups.set(part.prefix, g);
      continue;
    }
    const kindOf = kindPrefix(name);
    if (kindOf) kinds.set(kindOf, databaseWord(value));
    const list = urlListAddresses(name, value);
    if (list) {
      out.push(...list);
      continue;
    }
    const found = urlAddress(name, value) ?? dsnAddress(name, value);
    if (found) out.push(found);
    else out.push(...jsonAddresses(name, value, ports));
  }
  for (const [prefix, g] of groups) {
    const found = groupAddress(env, prefix, { ...g, kind: kinds.get(prefix) }, ports);
    if (found) out.push(found);
  }
  return out;
}

/**
 * libpq reads host, port, dbname and user from a service file (`pg_service.conf`, named by
 * PGSERVICE, located by PGSERVICEFILE) and what it says beats PGHOST/PGPORT. Twinfork does not
 * read that file — it could not rewrite it (rule 1), and the address in it would be invisible —
 * so the two variables go and the address is spelled by the others.
 */
const SERVICE_VARS = ["PGSERVICE", "PGSERVICEFILE"];

/** Remove the service variables. Returns the lines for the step journal. */
function dropServiceFile(env: Record<string, string>, ours: number): string[] {
  const found = SERVICE_VARS.filter((n) => env[n] !== undefined);
  if (!found.length) return [];
  for (const n of found) delete env[n];
  return [
    `taken from the environment: ${found.join(", ")} — the service file pg_service.conf sets the address over PGHOST/PGPORT, and Twinfork does not read it; the review database address is set by PGHOST/PGPORT (port ${ours}); the database name and user of the service file are not carried over`,
  ];
}

/**
 * libpq's own defaults — `psql -d app`, `createdb`, `pg_restore`, node-postgres' `new Client()` —
 * read PGHOST and PGPORT, and without them go to this machine's port 5432: the person's own
 * Postgres. So whatever the project's address looks like, these two always point at ours.
 */
function pinLibpqDefaults(env: Record<string, string>, ours: number, auth?: Credentials): void {
  if (!env.PGHOST && !env.PGHOSTADDR) env.PGHOST = "localhost";
  env.PGPORT ??= String(ours);
  if (auth) Object.assign(env, { PGUSER: auth.user, PGPASSWORD: auth.password });
}

/** A value that is nothing but a reference to another variable: `${DIRECT_URL}`, `$DIRECT_URL`. */
const WHOLE_REFERENCE = /^\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))$/;

/**
 * A variable whose value is only a reference to an address (`MIGRATE_URL=${DIRECT_URL}`), through
 * references to references: an expander (dotenv-expand and the like) turns it into that address, so
 * it gets the address as pinned — the value the guard checked. A reference to a variable that is not
 * there, or is no address, stays: an expander gives that one too. Lines for the step journal.
 */
function followReferences(env: Record<string, string>, addresses: Set<string>): string[] {
  const targetOf = (name: string) => {
    let target = name;
    for (let hops = 0; hops < 8; hops++) {
      const m = WHOLE_REFERENCE.exec(env[target] ?? "");
      if (!m) break;
      target = (m[1] ?? m[2]) as string;
    }
    return target;
  };
  // every chain is followed before any value changes
  const resolved = Object.keys(env).map((name) => [name, targetOf(name)] as const);
  const notes: string[] = [];
  for (const [name, target] of resolved) {
    if (target === name || !addresses.has(target)) continue;
    env[name] = env[target] as string;
    notes.push(
      `${name} holds only a reference to ${target}: set to its address, the review database's — as an expander of variables reads it`,
    );
  }
  return notes;
}

/**
 * Turn every Postgres address of `env` to `ours` (a port on this machine). `userPorts`: where the
 * user's instance listens. `auth`: who the review database lets in — every pinned address carries
 * it, libpq's PGUSER/PGPASSWORD too. An address elsewhere stops the step — unless it is only a weak
 * name without a port (DB_HOST=db.example.com could be MySQL), which is left as it is. Mutates `env`;
 * throws DatabaseAddressError. Returns what it removed, as lines for the step journal.
 */
export function pinDatabaseAddresses(
  env: Record<string, string>,
  ours: number,
  userPorts: number[],
  auth?: Credentials,
): string[] {
  const notes = dropServiceFile(env, ours);
  const found = findAddresses(env, [5432, ours, ...userPorts]);
  for (const a of found) {
    if (a.leads === "local" || !a.certain) continue;
    throw a.leads === "reference"
      ? new DatabaseAddressError(a.name, "", "reference")
      : new DatabaseAddressError(a.name, a.leads.foreign);
  }
  for (const a of found) {
    if (a.leads !== "local") continue;
    const pinned = a.pin(ours, auth);
    Object.assign(env, pinned.values);
    notes.push(...pinned.notes);
  }
  const whole = found.filter((a) => a.whole && a.leads === "local").map((a) => a.name);
  notes.push(...followReferences(env, new Set(whole)));
  pinLibpqDefaults(env, ours, auth);
  return notes;
}

/** Whether a value leads to a Postgres, wherever it is. */
export const leadsToPostgres = (env: Record<string, string>): boolean =>
  findAddresses(env, [5432]).some((a) => a.certain);

/**
 * The config has no `database`, so there is nothing to turn the addresses to: nothing is rewritten
 * or removed, a Postgres on this machine stops the step (`no-database`), an address elsewhere — or
 * one only a service file knows — is silence: a project may mean it, and needs no Postgres of ours.
 * The caller gives the project's own variables, not the person's shell: a PGHOST=localhost in the
 * shell must not stop every project without a database. A weak name (DB_HOST) counts only beside a
 * port a Postgres listens on by convention, or a driver setting that says Postgres. Half of a weak
 * address says neither, and silence would send migrate and seed into the person's database: it stops
 * the step too, unless the project shows another database elsewhere (`otherDatabase`, asked only then).
 */
export function refuseLocalPostgres(
  env: Record<string, string>,
  otherDatabase: () => boolean = () => false,
): void {
  const local = findAddresses(env, [5432]).filter((a) => a.leads === "local");
  const sure = local.find((a) => a.certain);
  if (sure) throw new DatabaseAddressError(sure.name, "", "no-database");
  const half = local.find((a) => a.half);
  if (half && !otherDatabase()) throw new DatabaseAddressError(half.name, "", "unsure");
}
