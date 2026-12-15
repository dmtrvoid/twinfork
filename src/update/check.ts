// Is a newer Twinfork published? One request to the npm registry for the package's `latest` tag
// (only the name goes out), the answer kept for a day in `~/.cache/twinfork/update.json`.
// A hook must not wait for the network: it reads the cache and starts the refresh in the background;
// the CLI may wait (2 s at most). No network, a broken cache, `TWINFORK_NO_UPDATE_CHECK=1`: silence.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "../fs-atomic.js";
import { cacheRoot } from "../state.js";
import { isNewer } from "./semver.js";

export const DIST_TAGS_URL = "https://registry.npmjs.org/-/package/twinfork/dist-tags";
export const CHECK_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 2000;

/** What is kept between runs. */
export interface UpdateCache {
  checkedAt: number;
  /** The `latest` tag the registry named last; null — it never answered. */
  latest: string | null;
  /** The version the person said no to: it is not offered again, the next one is. */
  skip?: string;
}

const cachePath = () => join(cacheRoot(), "update.json");

/** The check is off: `TWINFORK_NO_UPDATE_CHECK` set to anything but empty or 0. */
export function checkDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.TWINFORK_NO_UPDATE_CHECK;
  return v !== undefined && v !== "" && v !== "0";
}

export function readCache(path = cachePath()): UpdateCache | null {
  try {
    const c = JSON.parse(readFileSync(path, "utf8")) as Partial<UpdateCache>;
    if (typeof c.checkedAt !== "number") return null;
    return {
      checkedAt: c.checkedAt,
      latest: typeof c.latest === "string" ? c.latest : null,
      ...(typeof c.skip === "string" ? { skip: c.skip } : {}),
    };
  } catch {
    return null;
  }
}

function writeCache(cache: UpdateCache, path: string): void {
  try {
    writeAtomic(path, `${JSON.stringify(cache)}\n`);
  } catch {
    // the cache is a convenience: without it the next run asks again
  }
}

/** The registry's `latest`, or null: no network, a slow answer, a body of another form. */
export async function fetchLatest(fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchFn(DIST_TAGS_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    const latest = ((await res.json()) as { latest?: unknown }).latest;
    return typeof latest === "string" ? latest : null;
  } catch {
    return null;
  }
}

export interface CheckOptions {
  path?: string;
  now?: number;
  fetchFn?: typeof fetch;
}

/** Ask the registry now and keep the answer (a failed ask keeps the old `latest` and is not repeated for a day). */
export async function refresh(o: CheckOptions = {}): Promise<UpdateCache> {
  const path = o.path ?? cachePath();
  const old = readCache(path);
  const latest = (await fetchLatest(o.fetchFn)) ?? old?.latest ?? null;
  const cache: UpdateCache = {
    checkedAt: o.now ?? Date.now(),
    latest,
    ...(old?.skip ? { skip: old.skip } : {}),
  };
  writeCache(cache, path);
  return cache;
}

/** The newest version the person has not said no to, when it is newer than `installed`; else null. */
export function pending(installed: string, cache: UpdateCache | null): string | null {
  const latest = cache?.latest;
  if (!latest || latest === cache?.skip) return null;
  return isNewer(latest, installed) ? latest : null;
}

/** Say no to `version`: it is not offered again. */
export function skipVersion(version: string, path = cachePath()): void {
  const old = readCache(path);
  writeCache(
    { checkedAt: old?.checkedAt ?? Date.now(), latest: old?.latest ?? null, skip: version },
    path,
  );
}

/** Start `twinfork __update-check` detached: the refresh outlives the hook that asked for it. */
function refreshInBackground(): void {
  const entry = process.argv[1];
  if (!entry) return;
  try {
    spawn(process.execPath, [entry, "__update-check"], { detached: true, stdio: "ignore" })
      .on("error", () => {})
      .unref();
  } catch {
    // no refresh this time
  }
}

export interface AvailableOptions extends CheckOptions {
  installed: string;
  env?: NodeJS.ProcessEnv;
  /** A hook: read the cache, never wait; a stale cache is refreshed in the background (`refreshInBackground`). */
  background?: boolean;
  startBackground?: () => void;
}

/** The newer version to offer, or null: the check is off, nothing newer, said no to, not known yet. */
export async function updateAvailable(o: AvailableOptions): Promise<string | null> {
  if (checkDisabled(o.env)) return null;
  const path = o.path ?? cachePath();
  let cache = readCache(path);
  const stale = !cache || (o.now ?? Date.now()) - cache.checkedAt > CHECK_TTL_MS;
  if (stale) {
    if (o.background) {
      // Stamp the day first: sessions that start in a batch start one refresh, not one each.
      writeCache({ latest: null, ...cache, checkedAt: o.now ?? Date.now() }, path);
      (o.startBackground ?? refreshInBackground)();
    } else {
      cache = await refresh({ ...o, path });
    }
  }
  return pending(o.installed, cache);
}
