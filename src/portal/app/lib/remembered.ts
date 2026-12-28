// A choice the person made and the browser remembers: the theme, where the player stands. One
// key in localStorage, a fixed set of values; anything else in the storage (an old build's word,
// a hand edit) reads as the default. A closed storage (a private window, blocked site data) is
// not an error: the choice holds in memory until the page closes. The shape is what React's
// useSyncExternalStore wants: `get`, `subscribe`.

export interface Remembered<V extends string, D extends V | null> {
  /** The remembered value, or the default when nothing valid is stored. */
  get(): V | D;
  /** Remember it: in memory at once, in the storage if it lets us. */
  set(value: V): void;
  subscribe(fn: () => void): () => void;
}

interface Options {
  /** Follow another tab of the portal changing the same key. */
  crossTab?: boolean;
}

export function remembered<V extends string, D extends V | null>(
  key: string,
  values: readonly V[],
  fallback: D,
  { crossTab = false }: Options = {},
): Remembered<V, D> {
  const subs = new Set<() => void>();
  const valid = (v: string | null): V | D =>
    (values as readonly string[]).includes(v ?? "") ? (v as V) : fallback;
  const read = (): V | D => {
    try {
      return valid(localStorage.getItem(key));
    } catch {
      return fallback;
    }
  };
  const tell = () => {
    for (const fn of subs) fn();
  };

  // Read at the first `get`, not at import: the storage may be unreachable until then.
  let value: V | D | undefined;
  const get = (): V | D => {
    if (value === undefined) value = read();
    return value;
  };

  if (crossTab && typeof addEventListener === "function")
    addEventListener("storage", (e) => {
      if (e.key !== key) return;
      value = read();
      tell();
    });

  return {
    get,
    set(next) {
      value = next;
      try {
        localStorage.setItem(key, next);
      } catch {
        // storage closed: the choice lasts this page
      }
      tell();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

/**
 * Marks the browser keeps per key — a hint spent for a branch, a commit walked: `prefix + key` holds `word`. In memory first:
 * a closed storage keeps the mark for the page's life.
 */
export function marks(prefix: string, word: string) {
  const here = new Set<string>();
  return {
    has(key: string): boolean {
      if (here.has(key)) return true;
      try {
        return localStorage.getItem(prefix + key) === word;
      } catch {
        return false;
      }
    },
    set(key: string): void {
      here.add(key);
      try {
        localStorage.setItem(prefix + key, word);
      } catch {
        // the memory holds it
      }
    },
    drop(key: string): void {
      here.delete(key);
      try {
        localStorage.removeItem(prefix + key);
      } catch {
        // it was never there
      }
    },
    /** Tests only: the page's memory forgotten, the storage as it is. */
    forget(): void {
      here.clear();
    },
  };
}
