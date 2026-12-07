// A tiny state holder: `get` the state, `set` a patch, `subscribe` to changes — the shape
// React's useSyncExternalStore wants. A patch that changes nothing is skipped: chatty
// sources (scroll messages, resize observers) often repeat the state, and a new state object
// would re-render every reader for nothing.

export interface Store<T extends object> {
  get(): T;
  /** Merge a patch; a patch whose values are all already in the state does nothing. */
  set(patch: Partial<T>): void;
  subscribe(fn: () => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      const keys = Object.keys(patch) as Array<keyof T>;
      if (keys.every((k) => Object.is(state[k], patch[k]))) return;
      state = { ...state, ...patch };
      for (const fn of subs) fn();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}
