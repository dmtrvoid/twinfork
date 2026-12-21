// Where the edits of the branch show, and the search for a record (src/places/), under /api/pairs/:hash/places:
//   GET  places          the places of each edit, the records known, what the searches found (PlacesReply)
//   POST places/search   {place}: look for records of the place (`EditPlace.key`), a portion more; null — stop. 409 — it is
//                        no place of an edit, or one that is not searched
//   POST places/ports    the search ports of both versions, opened when first asked: {apps}; 409 — the pair's proxies are down
//   POST places/next     {done?}: what the last page said → {task}, the next one to open; null — the portion is over
//   POST places/pressed  {walk, look?}: where the walk by buttons stands, what the last one showed → {shows}, the edits (uids)
//   POST places/arrived  {uid}: the person was led to the edit by the way found; 409 — there is none to count
//   POST places/links    {app, links}: links the person's screen shows — records get known by them
// The event «places» carries the same answer as the GET, with the pair's hash, whenever a search moved it.
// A portal without branch maps or proxies answers 503.
import { componentsOf, elementsOf } from "../compare/inbound.js";
import { loadConfig } from "../config/load.js";
import type { Kept } from "../places/press.js";
import type { Places } from "../places/service.js";
import type {
  Instance,
  PressLook,
  PressSearch,
  SaidWord,
  TaskDone,
  Unread,
} from "../places/types.js";
import { NotReadyError, type ProxyRegistry } from "../proxy/registry.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { liveRow } from "./pair-route.js";

const UNREAD: ReadonlySet<string> = new Set<Unread>(["sign-in", "error", "slow", "writes"]);

const linksIn = (v: unknown): Instance[] =>
  (Array.isArray(v) ? (v as unknown[]) : []).flatMap((l) => {
    const { path, text } = (l ?? {}) as { path?: unknown; text?: unknown };
    return typeof path === "string" ? [{ path, text: typeof text === "string" ? text : "" }] : [];
  });

/** What a task said, as the page sent it; null — not that. */
function doneOf(v: unknown): TaskDone | null {
  const { n, links, entries, unread, tabs } = (v ?? {}) as Record<string, unknown>;
  if (typeof n !== "number") return null;
  if (unread !== undefined && !UNREAD.has(String(unread))) return null;
  if (entries !== undefined && !Array.isArray(entries)) return null;
  return {
    n,
    links: linksIn(links),
    ...(entries ? { entries: entries as TaskDone["entries"] } : {}),
    ...(unread ? { unread: unread as Unread } : {}),
    ...(tabs === true ? { tabs } : {}),
  };
}

const STATES: ReadonlySet<unknown> = new Set(["looking", "done", "stopped"]);
const KEPT: ReadonlySet<unknown> = new Set<Kept>(["writes", "asks", "leaves", "signs-out"]);

/** The walk by buttons, as the page sent it; null — not that. */
function walkOf(v: unknown): PressSearch | null {
  const { sha, app, path, state, tried } = (v ?? {}) as Record<string, unknown>;
  if (
    typeof sha !== "string" ||
    typeof path !== "string" ||
    !STATES.has(state) ||
    typeof tried !== "number"
  )
    return null;
  return {
    sha,
    app: typeof app === "string" ? app : null,
    path,
    state: state as PressSearch["state"],
    tried,
  };
}

const isSaid = (w: unknown): w is SaidWord =>
  typeof (w as SaidWord)?.file === "string" && typeof (w as SaidWord)?.text === "string";

/** What a button showed, as the page sent it; null — not that. */
function lookOf(v: unknown): PressLook | null {
  const { steps, entries, alone, words, ran, kept, file } = (v ?? {}) as Record<string, unknown>;
  const drew = (alone ?? {}) as Record<string, unknown>;
  const components = componentsOf(drew.components ?? []);
  const elements = elementsOf(drew.elements ?? []);
  if (!Array.isArray(steps) || !Array.isArray(entries) || !components || !elements) return null;
  if (!steps.every((s) => s?.step?.type === "click" && typeof s.name === "string")) return null;
  return {
    steps: steps as PressLook["steps"],
    entries: entries as PressLook["entries"],
    alone: { components, elements },
    ...(Array.isArray(words) ? { words: words.filter(isSaid) } : {}),
    ...(Array.isArray(ran) ? { ran: ran.filter((id) => typeof id === "string") } : {}),
    ...(KEPT.has(kept) ? { kept: kept as Kept } : {}),
    ...(typeof file === "string" ? { file } : {}),
  };
}

export function placesRoutes(
  root: string,
  live: { places: Places; proxies: ProxyRegistry } | null,
): Route<PairCtx>[] {
  return [
    liveRow(live, "GET", "places", async ({ res, pair }, { places }) =>
      send(res, 200, await places.reply(pair)),
    ),
    liveRow(live, "POST", "places/search", async ({ req, res, pair }, { places }) => {
      const { place } = (await readJson(req)) as { place?: unknown };
      if (typeof place !== "string" && place !== null)
        return send(res, 400, { error: "place — its key, or null to stop" });
      if (await places.search(pair, place)) return send(res, 200, { ok: true });
      send(res, 409, { error: "not a place to search" });
    }),
    liveRow(live, "POST", "places/ports", async ({ res, pair }, { places, proxies }) => {
      try {
        send(res, 200, {
          apps: await proxies.searchView(pair, loadConfig(root), await places.marks(pair)),
        });
      } catch (e) {
        if (e instanceof NotReadyError) return send(res, 409, { error: e.message });
        throw e;
      }
    }),
    liveRow(live, "POST", "places/next", async ({ req, res, pair }, { places }) => {
      const { done } = (await readJson(req)) as { done?: unknown };
      const said = done === undefined ? undefined : doneOf(done);
      if (said === null) return send(res, 400, { error: "bad task" });
      send(res, 200, { task: await places.next(pair, said) });
    }),
    liveRow(live, "POST", "places/pressed", async ({ req, res, pair }, { places }) => {
      const { walk, look } = (await readJson(req)) as Record<string, unknown>;
      const [at, said] = [walkOf(walk), look === undefined ? undefined : lookOf(look)];
      if (!at || said === null) return send(res, 400, { error: "bad walk" });
      send(res, 200, { shows: await places.pressed(pair, at, said) });
    }),
    liveRow(live, "POST", "places/arrived", async ({ req, res, pair }, { places }) => {
      const { uid } = (await readJson(req)) as { uid?: unknown };
      if (typeof uid !== "string") return send(res, 400, { error: "uid — the edit" });
      if (await places.arrived(pair, uid)) return send(res, 200, { ok: true });
      send(res, 409, { error: "no way to it" });
    }),
    liveRow(live, "POST", "places/links", async ({ req, res, pair }, { places }) => {
      const { app, links } = (await readJson(req)) as { app?: unknown; links?: unknown };
      await places.links(pair, typeof app === "string" ? app : null, linksIn(links));
      send(res, 200, { ok: true });
    }),
  ];
}
