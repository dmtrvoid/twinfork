// The one place that knows what an environment variable's name or value says about the
// project's infrastructure. Two readers share it: `init` (src/detect — which variables hold the
// project's own port) and the runtime guard (src/db-address.ts — which values lead to Postgres),
// so a variable can never be "not a port" for one and "a database" for the other by accident.
import { LISTEN_HOST_SOURCE } from "./text/loopback.js";

/**
 * The .env files of a dev server, lowest priority first: later over earlier (Vite's order, see
 * src/env.ts). `init` reads the same files, the highest first.
 */
export const DOTENV_FILES = [".env", ".env.local", ".env.development", ".env.development.local"];

/** Ports that belong to a database or other infra sidecar, never to the app itself. */
export const INFRA_PORT_NAMES = new Set([
  "POSTGRES_PORT",
  "PGPORT",
  "DB_PORT",
  "DATABASE_PORT",
  "MYSQL_PORT",
  "MARIADB_PORT",
  "MONGO_PORT",
  "MONGODB_PORT",
  "REDIS_PORT",
  "SMTP_PORT",
  "MAIL_PORT",
  "RABBITMQ_PORT",
  "ELASTICSEARCH_PORT",
  "MEMCACHED_PORT",
  "KAFKA_PORT",
  "ZOOKEEPER_PORT",
  "CLICKHOUSE_PORT",
  "MINIO_PORT",
]);

/**
 * A name that is about storage or a sidecar, whatever its value looks like. KV, S3 and CACHE are the optional stores of a
 * project (Upstash-style KV, a bucket, a cache): infrastructure like Redis. A name never lets a value
 * through the runtime guard: `db-address.ts` reads values, and a Postgres URL in `KV_URL` is refused all the same.
 */
const INFRA_TOKEN =
  /(^|_)(DATABASE|DB|POSTGRES|POSTGRESQL|PG|MYSQL|MARIADB|MONGO|MONGODB|REDIS|SMTP|MAIL|RABBITMQ|ELASTICSEARCH|MEMCACHED|KAFKA|ZOOKEEPER|CLICKHOUSE|MINIO|NATS|STATSD|JAEGER|OTEL|KV|S3|CACHE)(_|$)/;
export const isInfraName = (name: string) => INFRA_TOKEN.test(name);

/**
 * The port of a helper server the dev command starts beside the app (`OPENPENCIL_DEV_MCP_PORT`, `FOO_INSPECTOR_PORT`,
 * `VITE_DEV_HMR_PORT`): not a service of the config, a port every version would take. The dev server's
 * own port (`VITE_DEV_SERVER_PORT`) is none.
 */
const HELPER_PORT =
  /(?:^|_)(?:MCP|INSPECTOR)_PORT$|_DEV_(?!SERVER_|HTTP_|WEB_|APP_)[A-Z0-9_]+_PORT$/;
export const isHelperPortName = (name: string) => HELPER_PORT.test(name);

/**
 * `API_ORIGIN`, `API_URL`, `VITE_API_BASE`: a variable that holds the address of another service
 * of the project (not a database or sidecar: `ELASTICSEARCH_URL` is infrastructure). What init asks about when
 * nothing listens on the address.
 */
const SERVICE_ADDRESS_NAME = /_(?:ORIGIN|URL|BASE)$/;
export const isServiceAddressName = (name: string) =>
  SERVICE_ADDRESS_NAME.test(name) && !isInfraName(name);

/**
 * A name that says what it holds, and it is not an address: the environment or mode of the run, a debug or log switch.
 * `NODE_ENV === "development" ? ["http://localhost:5173"]` is no address of a service.
 */
const NOT_ADDRESS_NAME =
  /(^|_)(ENV|ENVIRONMENT|MODE|STAGE|DEBUG|VERBOSE|LOG_?LEVEL|LOG_?FORMAT|LOG_?FILE)$|^NODE_OPTIONS$/;

/**
 * A variable that is linked to the service listening on the local address in its value: any name but an infrastructure
 * one and one that is plainly no address — `API_HOST`, `API_TARGET`, `PROXY_TARGET`, `BACKEND_ADDR` as well as
 * `API_ORIGIN`. Only a name of `isServiceAddressName` is asked about when nothing listens there.
 */
export const isLinkableAddressName = (name: string) =>
  !isInfraName(name) && !NOT_ADDRESS_NAME.test(name);

export const DATABASE_URL_NAME = /^(?:[A-Z0-9]+_)?DATABASE_URL$/;

/** What a value says is a Postgres URL: the scheme lives with the one parser of such URLs. */
export { POSTGRES_URL } from "./text/pg-url.js";

/**
 * A variable that spells a listen address instead of a port: `ADDR=:8080`, `HTTP_ADDR=0.0.0.0:3000`,
 * `LISTEN=localhost:9000`. Never a sidecar's address.
 */
const LISTEN_TOKENS = "ADDR|ADDRESS|LISTEN|BIND";
const LISTEN_NAME = new RegExp(`(^|_)(${LISTEN_TOKENS})$`);
export const isListenName = (name: string) => LISTEN_NAME.test(name) && !isInfraName(name);

/**
 * The service a port variable belongs to, by its name: API_PORT ↔ api, WEB_PORT ↔ web,
 * FRONTEND_PORT ↔ frontend, HTTP_ADDR ↔ http. "" for PORT/ADDR alone. The suffix is a port's
 * (`PORT`) or a listen address's (`isListenName`), the one list of both.
 */
export const serviceOfPort = (name: string) =>
  name
    .replace(new RegExp(`_?(PORT|${LISTEN_TOKENS})$`), "")
    .toLowerCase()
    .replace(/_/g, "-");

/**
 * PORT, ADDR, LISTEN, HTTP_ADDR: the port variable of "the" server of a folder, not of a named
 * one — the prefix is empty or says only "web server" (http, https, server, app).
 */
export const isGenericPort = (name: string) =>
  ["", "http", "https", "server", "app"].includes(serviceOfPort(name));

export interface ListenAddress {
  /** Everything before the port: "", "0.0.0.0", "localhost". */
  host: string;
  port: number;
  /** Written with a colon (`:8080`, `localhost:8080`), not as a bare number. */
  address: boolean;
}

const LISTEN = new RegExp(`^(${LISTEN_HOST_SOURCE})?(:)?(\\d{1,5})$`, "i");

/** `:8080`, `0.0.0.0:3000`, `[::]:8080`, `localhost:9000` — or a bare port number. */
export function parseListen(value: string): ListenAddress | undefined {
  const text = value.trim();
  const m = LISTEN.exec(text);
  const port = Number(m?.[3]);
  if (!m || !(port >= 1 && port <= 65535)) return undefined;
  // "localhost8080" is no address: a host needs its colon
  if (m[1] && !m[2]) return undefined;
  return { host: m[1] ?? "", port, address: m[2] !== undefined };
}

/** A database a project may name. Only Postgres gets a server of the review's own (README). */
export type DatabaseKind =
  | "Postgres"
  | "MySQL"
  | "MariaDB"
  | "SQL Server"
  | "MongoDB"
  | "Oracle"
  | "SQLite";

/**
 * The databases other than Postgres whose server the person runs on the machine, or somewhere: a
 * migrate or a seed of the review would write into it. SQLite is not one: its database is a file the
 * version's worktree has its own copy of (or makes anew), not a server of the person's.
 */
export type OtherDatabase = Exclude<DatabaseKind, "Postgres" | "SQLite">;

/** The words a driver setting uses (Laravel's DB_CONNECTION, Sequelize's dialect, Django's ENGINE's last part). */
const DATABASE_WORDS: [RegExp, DatabaseKind][] = [
  [/^(?:pgsql|pg|postgis|postgres(?:ql)?(?:_\w+)?)$/, "Postgres"],
  [/^(?:mysql[i2]?|pdo_mysql)$/, "MySQL"],
  [/^mariadb$/, "MariaDB"],
  [/^(?:sqlsrv|mssql|sqlserver|tedious)$/, "SQL Server"],
  [/^mongo(?:db)?$/, "MongoDB"],
  [/^(?:oracle(?:db)?|oci8)$/, "Oracle"],
  [/^(?:sqlite3?|better-sqlite3)$/, "SQLite"],
];

/** The database a driver word names: `pgsql`, `mysql`, `django.db.backends.postgresql`. */
export function databaseWord(value: string): DatabaseKind | undefined {
  const word = value.trim().toLowerCase().split(".").pop() ?? "";
  return DATABASE_WORDS.find(([re]) => re.test(word))?.[1];
}

/**
 * A variable that says which database the variables of its prefix lead to: Laravel's DB_CONNECTION,
 * TypeORM's DB_TYPE, Sequelize's DB_DIALECT, Django's DB_ENGINE, knex's DB_CLIENT. The prefix is the
 * one of dbPart: `DB_CONNECTION` speaks for DB_HOST and DB_PORT.
 */
const KIND_NAME = /^((?:.*_)?(?:DB|DATABASE)_)(?:CONNECTION|DRIVER|DIALECT|ENGINE|TYPE|CLIENT)$/;
export const kindPrefix = (name: string): string | undefined => KIND_NAME.exec(name)?.[1];

/**
 * The scheme of a URL of a database other than Postgres: `mysql://`, SQLAlchemy's
 * `mysql+pymysql://`, `jdbc:mysql://`, `mongodb+srv://`, `sqlserver://`. Redis, a cache, is none.
 */
const OTHER_URL: [RegExp, OtherDatabase][] = [
  [/^(?:jdbc:)?mysqlx?(?:\+[a-z0-9_]+)?:\/\//i, "MySQL"],
  [/^(?:jdbc:)?mariadb(?:\+[a-z0-9_]+)?:\/\//i, "MariaDB"],
  [/^mongodb(?:\+srv)?:\/\//i, "MongoDB"],
  [/^(?:jdbc:)?(?:sqlserver|mssql)(?:\+[a-z0-9_]+)?:\/\//i, "SQL Server"],
  [/^(?:jdbc:)?oracle(?:\+[a-z0-9_]+)?:/i, "Oracle"],
];

/**
 * A database other than Postgres that a variable of the project names: a URL of one, or a driver
 * setting (DB_CONNECTION=mysql). The value is never repeated — it may hold a password.
 */
export function otherDatabaseOf(name: string, value: string): OtherDatabase | undefined {
  const text = value.trim();
  const byUrl = OTHER_URL.find(([re]) => re.test(text))?.[1];
  if (byUrl) return byUrl;
  if (!kindPrefix(name)) return undefined;
  const kind = databaseWord(text);
  return kind === "Postgres" || kind === "SQLite" ? undefined : kind;
}

/** Which half of a database address a variable carries, and whom it belongs with. */
export interface DbPart {
  part: "host" | "port";
  /** Variables with the same prefix are one address: PG + HOST/PORT, APP_DB_ + HOST/PORT. */
  prefix: string;
  /** PG*, POSTGRES_*: unmistakably Postgres. DB_*, DATABASE_*: could be MySQL — checked by port. */
  strong: boolean;
}

const STRONG = /^((?:.*_)?(?:PG|POSTGRES|POSTGRESQL)_?)(HOSTADDR|HOSTNAME|HOST|PORT)$/;
const WEAK = /^((?:.*_)?(?:DB|DATABASE)_)(HOSTNAME|HOST|ADDRESS|ADDR|SERVER|PORT)$/;

export function dbPart(name: string): DbPart | undefined {
  for (const [re, strong] of [
    [STRONG, true],
    [WEAK, false],
  ] as const) {
    const m = re.exec(name);
    if (m?.[1] && m[2]) return { part: m[2] === "PORT" ? "port" : "host", prefix: m[1], strong };
  }
  return undefined;
}
