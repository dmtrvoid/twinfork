// What an app keeps in the browser — its storages, the cookies a script sees, its databases — is, in a page nobody sees, a copy
// that goes with the page: nothing of the person's may change by it, and nothing it writes stays. The storages begin as the
// version on screen has them (vault.ts).
import { fromVault, keptHere } from "./vault.js";

export function keepBrowserToItself() {
  const kept = fromVault() ?? keptHere();
  for (const [name, pairs] of [
    ["localStorage", kept.local],
    ["sessionStorage", kept.session],
  ] as const) {
    const copy = ownStorage(pairs);
    Object.defineProperty(window, name, { configurable: true, get: () => copy });
  }
  const jar = new Map(
    document.cookie.split(/;\s*/).flatMap((c): Array<[string, string]> => {
      const eq = c.indexOf("=");
      return c ? [[eq < 0 ? c : c.slice(0, eq), c]] : [];
    }),
  );
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () => [...jar.values()].join("; "),
    set: (v: string) => {
      const pair = String(v).split(";")[0]?.trim() ?? "";
      const name = pair.split("=")[0] ?? "";
      if (/max-age\s*=\s*(?:0|-\d+)|expires\s*=\s*\w+,?\s*0?1[- ]jan[- ]1970/i.test(v))
        jar.delete(name);
      else jar.set(name, pair);
    },
  });
  // Its databases are the origin's, as the storage is: opened under a name of this page's own.
  const own = `twinfork-unseen-${performance.timeOrigin}-`;
  if (window.indexedDB) {
    const { open, deleteDatabase } = IDBFactory.prototype;
    IDBFactory.prototype.open = function (name: string, version?: number) {
      const at = `${own}${name}`;
      addEventListener("pagehide", () => deleteDatabase.call(indexedDB, at), { once: true });
      return version === undefined ? open.call(this, at) : open.call(this, at, version);
    };
    IDBFactory.prototype.deleteDatabase = function (name: string) {
      return deleteDatabase.call(this, `${own}${name}`);
    };
  }
}

/** A storage of this page alone, with what the origin's had as the page opened. */
function ownStorage(kept: Array<[string, string]>): Storage {
  const all = new Map(kept);
  const api = {
    get length() {
      return all.size;
    },
    key: (i: number) => [...all.keys()][i] ?? null,
    getItem: (k: string) => all.get(String(k)) ?? null,
    setItem: (k: string, v: string) => void all.set(String(k), String(v)),
    removeItem: (k: string) => void all.delete(String(k)),
    clear: () => all.clear(),
  };
  const own = (k: string | symbol): k is string => typeof k === "string" && all.has(k);
  return new Proxy(api as unknown as Storage, {
    get: (t, k) => (k in t ? Reflect.get(t, k) : own(k) ? all.get(k) : undefined),
    set: (_t, k, v) => {
      all.set(String(k), String(v));
      return true;
    },
    deleteProperty: (_t, k) => {
      all.delete(String(k));
      return true;
    },
    has: (t, k) => k in t || own(k),
    ownKeys: () => [...all.keys()],
    getOwnPropertyDescriptor: (_t, k) =>
      own(k)
        ? { value: all.get(k), writable: true, enumerable: true, configurable: true }
        : undefined,
  });
}
