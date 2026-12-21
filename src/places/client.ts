// The keeper's routes of the places, as the portal's page calls them (src/portal/places-routes.ts).
import type { SearchApp } from "../compare/view.js";
import type {
  Instance,
  PlacesReply,
  PressLook,
  PressSearch,
  SearchTask,
  TaskDone,
} from "./types.js";

export interface PlacesClient {
  /** Where each edit shows, and what the searches found. */
  places(hash: string): Promise<PlacesReply>;
  /** Look for records of the place (`EditPlace.key`), a portion more; null — stop. */
  search(hash: string, place: string | null): Promise<void>;
  /** The search ports of both versions; opened when first asked. */
  ports(hash: string): Promise<{ apps: SearchApp[] }>;
  /** What the last task said, and the next one; null — the portion is over. */
  next(hash: string, done?: TaskDone): Promise<{ task: SearchTask | null }>;
  /** Where the walk by buttons stands, with what the last one showed; → the edits (uids) it showed. */
  pressed(hash: string, walk: PressSearch, look?: PressLook): Promise<{ shows: string[] }>;
  /** The person was led to the edit by the way found, and the page shows what came of it. */
  arrived(hash: string, uid: string): Promise<void>;
  /** Links the person's own screen shows: records get known with no page opened for it. */
  links(hash: string, app: string | null, links: readonly Instance[]): Promise<void>;
}

/** `call` — the page's way to its keeper: JSON out and in, the token with what changes something, an error answer thrown. */
export function placesClient(
  call: <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<T>,
): PlacesClient {
  const at = (hash: string, name = "") => `/api/pairs/${hash}/places${name}`;
  return {
    places: (hash) => call("GET", at(hash)),
    search: async (hash, place) => {
      await call("POST", at(hash, "/search"), { place });
    },
    ports: (hash) => call("POST", at(hash, "/ports"), {}),
    next: (hash, done) => call("POST", at(hash, "/next"), done ? { done } : {}),
    pressed: (hash, walk, look) => call("POST", at(hash, "/pressed"), { walk, look }),
    arrived: async (hash, uid) => {
      await call("POST", at(hash, "/arrived"), { uid });
    },
    links: async (hash, app, links) => {
      await call("POST", at(hash, "/links"), { app, links });
    },
  };
}
