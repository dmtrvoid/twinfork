// Contract for per-version Postgres servers. One server per side of a pair: own data dir,
// own port, same database name and user as the project's DATABASE_URL, a password of its own.
// Implemented in src/db/postgres.ts; the orchestrator only uses these signatures.

export interface PgInstance {
  /** Absolute path of the cluster directory (PGDATA). Its parent exists. */
  dataDir: string;
  port: number;
  user: string;
  /** Every client proves it (scram-sha-256, TCP and socket); never empty for a server of ours. */
  password: string;
  database: string;
  /** Shown in `ps` via cluster_name, e.g. "twinfork-1a2b3c4d-base". */
  clusterName: string;
}

/**
 * A version's server: no cluster; proven not running; running; or «unknown» — it could not be told (`ps` did not answer, or printed the folder so that it cannot be compared). Unknown is never «stopped»:
 * nothing is removed, restarted or called dead on it.
 */
export type PgStatus = "absent" | "stopped" | "running" | "unknown";

/** Receives every output line of the underlying commands, for the portal's log tail. */
export type LineSink = (line: string) => void;

export interface PgApi {
  /** Parse user, password and database out of a postgres:// URL (defaults: postgres/""/postgres). */
  parseDatabaseUrl(url: string): { user: string; password: string; database: string };
  /**
   * The user, password and database the version's server at `dataDir` lets in: the project's user
   * and database; the password of `projectUrl`, else the version's own (made on first ask, kept
   * beside the cluster while its folder is there; "" once it is gone).
   */
  access(dataDir: string, projectUrl: string): { user: string; password: string; database: string };
  /** The project's URL with host → localhost, port, user and password → the server's; query kept. */
  instanceUrl(projectUrl: string, own: Pick<PgInstance, "port" | "user" | "password">): string;
  status(dataDir: string): Promise<PgStatus>;
  /**
   * initdb (scram-sha-256, the password) + create the database. No-op when the cluster exists.
   * Cut short (`signal`): fails at once, the half-made cluster wiped.
   */
  init(instance: PgInstance, log: LineSink, signal?: AbortSignal): Promise<void>;
  /**
   * Start and wait until it accepts connections; before it, pg_hba.conf and the role's password
   * are set to the instance's. No-op when already running on that port. Cut short (`signal`): fails
   * at once, and a server it had brought up meanwhile is stopped.
   */
  start(instance: PgInstance, log: LineSink, signal?: AbortSignal): Promise<void>;
  /** Stop; never hangs on a dead postmaster. No-op when not running. */
  stop(dataDir: string, log: LineSink): Promise<void>;
  /** Stop and delete the data dir and the version's password beside it. */
  remove(dataDir: string, log: LineSink): Promise<void>;
}
