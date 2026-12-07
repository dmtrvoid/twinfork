// One randomness for both versions: a library that
// names its nodes by `Math.random` (select2: `select2-data-37-xiak`) or an app that names a new thing by
// `crypto.getRandomValues` (em: a thought at `/~/<32 hex>`) gives the two versions different names for the same
// thing — noise in every frame, and the mirrored version sent to an address of the other's id, where nothing is.
// Both versions get the same seed in their config (the pair and its run), so the same calls give the same numbers.
//
// The sequence goes on across the version's page loads (its state is kept in the version's own storage): started
// over at every load, it would hand a reloaded page the very ids its earlier load already gave to things it
// stored — two thoughts with one id. Only the frame the person sees moves it on. Base's second open and the
// branch's probe (`keep: false`) draw what the version's last seen page drew from its start and keep nothing:
// base's second open shares base's storage, and what the app writes there as it opens (em: its first thoughts)
// must have the ids base's page gave them, not a second set; moving the sequence on there would move it on one
// side only.
// What it does not hold: a version that calls it a different number of times (the branch added a call) parts
// from there on; a Web Worker keeps the browser's own; time and other sites' answers are not touched.

/** Where the sequence's state is kept, in the version's own storage. */
export const RANDOM_KEY = "__twinfork_random";

/** What `install` needs of a window: the three sources and somewhere to keep the state. */
export interface RandomHost {
  Math: { random: () => number };
  crypto: Pick<Crypto, "getRandomValues"> & Partial<Pick<Crypto, "randomUUID">>;
  localStorage?: Pick<Storage, "getItem" | "setItem">;
}

type State = [number, number, number, number];

/** Four 32-bit words from a text (cyrb128): the generator's start. */
function seedOf(text: string): State {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** sfc32: the next 32-bit word, the state moved on in place. */
function next(s: State): number {
  const t = (((s[0] + s[1]) | 0) + s[3]) | 0;
  s[3] = (s[3] + 1) | 0;
  s[0] = s[1] ^ (s[1] >>> 9);
  s[1] = (s[2] + (s[2] << 3)) | 0;
  s[2] = (s[2] << 21) | (s[2] >>> 11);
  s[2] = (s[2] + t) | 0;
  return t >>> 0;
}

const isState = (v: unknown): v is State =>
  Array.isArray(v) && v.length === 4 && v.every((w) => Number.isInteger(w));

/**
 * What this version kept for this seed: where its sequence stands (`state`) and where the last page the person saw
 * started from (`start`). Another seed's (an earlier run of the pair) starts over.
 */
function stored(host: RandomHost, seed: string): { state: State; start: State } | null {
  try {
    const kept: unknown = JSON.parse(host.localStorage?.getItem(RANDOM_KEY) ?? "null");
    if (!kept || typeof kept !== "object") return null;
    const {
      seed: was,
      state,
      start,
    } = kept as { seed?: unknown; state?: unknown; start?: unknown };
    if (was !== seed || !isState(state)) return null;
    return { state, start: isState(start) ? start : state };
  } catch {
    return null;
  }
}

/**
 * A typed array of integers — what `getRandomValues` fills; anything else (floats, a DataView) is the browser's to refuse.
 * By its name, not `instanceof`: an array made in another frame of the page is no instance of this frame's classes.
 */
const isIntegerArray = (a: unknown): a is ArrayBufferView =>
  ArrayBuffer.isView(a) && /^(?:Big)?(?:Ui|I)nt\d+(?:Clamped)?Array$/.test(a.constructor.name);

/**
 * `Math.random`, `crypto.getRandomValues` and `crypto.randomUUID` of `host` give one sequence from `seed`, picked
 * up where this version's last page left it. `keep` false (a frame nobody sees): the same numbers as the page the
 * person saw drew from its start, and nothing kept — what the app writes there as it opens has that page's ids.
 */
export function installSameRandom(host: RandomHost, seed: string, keep = true): void {
  const was = stored(host, seed);
  const state: State = [
    ...(keep ? (was?.state ?? seedOf(seed)) : (was?.start ?? seedOf(seed))),
  ] as State;
  const start = [...state];
  const write = () => {
    try {
      host.localStorage?.setItem(RANDOM_KEY, JSON.stringify({ seed, state, start }));
    } catch {
      // Storage full or refused: the sequence goes on in this page, a reload starts it over.
    }
  };
  if (keep) write();
  let dirty = false;
  // One write per task that drew numbers, not one per number: an animation may draw thousands a frame.
  const kept = () => {
    if (!keep || dirty) return;
    dirty = true;
    queueMicrotask(() => {
      dirty = false;
      write();
    });
  };
  const word = () => {
    kept();
    return next(state);
  };
  host.Math.random = () => word() / 4294967296;
  const own = host.crypto.getRandomValues.bind(host.crypto);
  host.crypto.getRandomValues = ((array: ArrayBufferView) => {
    if (!isIntegerArray(array)) return own(array as Uint8Array<ArrayBuffer>);
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    for (let i = 0; i < bytes.length; i += 4) {
      const w = word();
      for (let j = 0; j < 4 && i + j < bytes.length; j++) bytes[i + j] = (w >>> (8 * j)) & 255;
    }
    return array;
  }) as Crypto["getRandomValues"];
  if (host.crypto.randomUUID) {
    host.crypto.randomUUID = (() => {
      const b = host.crypto.getRandomValues(new Uint8Array(16));
      b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
      b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
      const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }) as Crypto["randomUUID"];
  }
}
