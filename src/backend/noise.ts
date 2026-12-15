// Noise of an answer by experience: base's proxy asks a
// safe GET of the app's data once more (src/proxy/index.ts), and what base answered differently to
// the same request is that request's noise — per method and path template, kept for the pair:
// - a status of another code (503 and then 200, 200 and then 201): base does not agree with itself, the branch's
//   status is not held against it;
// - places of the shape that differ (null ↔ string, a field that comes and goes): the backend comparison compares the
//   shapes without them (src/http-shape/noise.ts);
// - values that differ (a counter, an uptime, a random number the masking rules do not know): the data check
//   gets them next to the answer (`RequestFact.noise`) and says «base answers
//   differently each time» of a value on screen that is one (src/data/noise.ts, src/data/analyze.ts).
// Next to the rules (src/data/normalize.ts masks times and generated ids), not instead of them.

import { type Seen, valueNoise } from "../data/noise.js";
import { maskedNow } from "../data/normalize.js";
import type { NoisePlace, NoisyField } from "../data/types.js";
import { shapeNoise } from "../http-shape/noise.js";
import { isServerCode, requestName } from "../http-shape/pairing.js";
import type { Reanswer, Trace } from "./types.js";

/** What base's two answers to one request taught about it. */
export interface Noise {
  /** Its status code is not stable. */
  status: boolean;
  /** Places of the shape that differ (src/http-shape/noise.ts notation). */
  shape: ReadonlySet<string>;
  /** Places of the value that differ, in the same notation, with what base said there first and again. */
  value: ReadonlyMap<string, Seen>;
}

/** Requests kept (method and template) and places kept per request: bounds, not expectations. */
const MAX_REQUESTS = 1000;
const MAX_PLACES = 200;

interface Entry {
  status: boolean;
  shape: Set<string>;
  value: Map<string, Seen>;
}

const add = (to: Set<string>, places: string[]) => {
  for (const p of places) if (to.size < MAX_PLACES) to.add(p);
};

/** What base's second asks taught, per method and path template; the pair's observer keeps one. */
export class NoiseBook {
  private readonly entries = new Map<string, Entry>();

  /** Base's answer `first` to a request and its answer `again` to the same request asked once more. */
  learn(first: Trace, again: Reanswer): void {
    const key = requestName(first);
    const e = this.entries.get(key) ?? { status: false, shape: new Set(), value: new Map() };
    this.entries.delete(key);
    this.entries.set(key, e);
    if (this.entries.size > MAX_REQUESTS) {
      this.entries.delete(this.entries.keys().next().value ?? "");
    }
    // A 304 is the browser's cache answering, not base disagreeing with itself.
    if (!isServerCode(first.status) || !isServerCode(again.status)) return;
    // The code, not the class — the status is compared by code.
    // Bodies of one status only: an error's body against a success's says nothing.
    if (first.status !== again.status) {
      e.status = true;
      return;
    }
    if (first.shape !== null && again.shape !== null)
      add(e.shape, shapeNoise(first.shape, again.shape));
    if (first.value !== undefined && again.value !== undefined) {
      for (const [place, seen] of valueNoise(maskedNow(first.value), maskedNow(again.value))) {
        if (e.value.size < MAX_PLACES && !e.value.has(place)) e.value.set(place, seen);
      }
    }
  }

  /** The noise known of the requests `of` (one group of a pairing — base's side): all of theirs. */
  of(requests: readonly { method: string; path: string }[]): Noise | null {
    const known = [...new Set(requests.map(requestName))]
      .map((k) => this.entries.get(k))
      .filter((e): e is Entry => e !== undefined);
    if (!known.length) return null;
    return {
      status: known.some((e) => e.status),
      shape: new Set(known.flatMap((e) => [...e.shape])),
      value: new Map(known.flatMap((e) => [...e.value])),
    };
  }

  /** Every value place found so far, per request: the list «Noisy fields» shows them. */
  found(): NoisyField[] {
    return [...this.entries].flatMap(([request, e]) =>
      [...e.value.keys()].map((field) => ({ request, field })),
    );
  }
}

/**
 * The noise of one request as the data check gets it next to the answer: the places learned (`value`), and
 * the fields a person marked «always differs» for this request (`marked`, `.twinfork/noise.json`).
 */
export function noisePlaces(
  value: ReadonlyMap<string, Seen> | undefined,
  marked: ReadonlyArray<{ field: string; compare?: true }>,
): NoisePlace[] {
  const out = new Map<string, NoisePlace>();
  for (const [place, seen] of value ?? []) out.set(place, seen ? { place, seen } : { place });
  // «Compare it» is no noise: the place goes along so the data check does not call it made anew (src/data/server-made.ts).
  for (const { field: place, compare } of marked) {
    out.set(place, {
      ...out.get(place),
      place,
      ...(compare ? { compare: true } : { marked: true }),
    });
  }
  return [...out.values()];
}
