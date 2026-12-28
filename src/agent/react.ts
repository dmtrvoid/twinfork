// The front's facts: which React components draw the snapshot, with what props, and where
// their code is; and which code made each request. Read from the page's fiber tree — the DOM of
// the app is never touched; what is found travels to the portal as data (a "facts" message).
// - bippy installs the React DevTools hook (this script runs at the end of <head>, before the
//   app's modules), finds a node's fiber and names components; bippy/source maps React 19's
//   `_debugStack` through the dev server's source maps to a file and a line.
// - Without bippy's lookup a node's fiber is still on the node itself (`__reactFiber$…`); without
//   `_debugStack` (a production build) components have no source: react "prod".
// - Requests to another origin go past the version's proxy: they are counted, not logged — an
//   API on another port means Twinfork does not see what the server sent. So may a
//   Service Worker's cache: whether one controls the document is said too.
import {
  type Fiber,
  getDisplayName,
  getFiberFromHostInstance,
  getLatestFiber,
  getRDTHook,
  installRDTHook,
  isCompositeFiber,
} from "bippy";
import {
  getDefinitionFrameFromOwnedChild,
  parseStack,
  type StackFrame,
  symbolicateStack,
} from "bippy/source";
import {
  AGENT_SCRIPT_PATH,
  AGENT_SOURCE_PATH,
  SERVER_FRAME,
  type Started,
} from "../compare/protocol.js";
import { canonicalQuery, maskValue, PROPS_CUT } from "../data/normalize.js";
import type {
  CompFact,
  CrossOrigin,
  FrontFacts,
  Json,
  RequestOrigin,
  SourceRef,
  Unplaced,
  WrittenPlace,
} from "../data/types.js";
import { MAX_PLACE_NODES } from "../data/types.js";
import { LOOPBACK } from "../text/loopback.js";
import { pageNow, realNow } from "./clock.js";
import { currentOwn } from "./own.js";
import { type ServerOwner, serverFrameOf, serverOwnerOf } from "./server-owner.js";

/** The page's own fetch, before anyone wraps it: source maps are read with it, unseen. */
const nativeFetch = window.fetch.bind(window);

const MAX_COMPS = 3000;
/** Fibers walked at most for the components no element leads to (`componentsOnPage`); a heavy page has some tens of thousands. */
const MAX_FIBERS = 200_000;
const MAX_REQUESTS = 200;
const MAX_FRAMES = 6;
/** Props larger than this (as JSON) are replaced by their size: a list item is not a database. */
const MAX_PROPS = 8000;
/** Mapped places in the code kept at most: Vite's `?t=` after each edit makes new ones. */
const MAX_MAPPED = 5000;
/** Places of elements told of one snapshot at most. */
const MAX_PLACES = 5000;
/** Origins of an API on another port kept at most. */
const MAX_ORIGINS = 5;

/**
 * Where a request goes, seen from the page `here`: its own origin (null — the proxy sees it),
 * this machine on another port or name («local»: the app's own API, unobserved), another host
 * («remote»: analytics, fonts, an API elsewhere). Not a network request (data:, blob:) — null.
 */
export function crossOriginKind(url: URL, here: URL): "local" | "remote" | null {
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.origin === here.origin) return null;
  return LOOPBACK.test(url.hostname) ? "local" : "remote";
}

try {
  installRDTHook();
} catch {
  // another hook is there already (React DevTools): fibers are still on the nodes
}

/** A node's fiber: bippy's lookup, else the `__reactFiber$…` property React puts on it. */
function fiberOf(el: Element): Fiber | null {
  try {
    const f = getFiberFromHostInstance(el);
    if (f) return f;
  } catch {
    // fall through to the property
  }
  // An own property: no need to walk the DOM prototype chain.
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  return key ? ((el as unknown as Record<string, Fiber>)[key] ?? null) : null;
}

/** React registered with the hook: without a renderer there is no fiber to look for. */
function hasRenderer(): boolean {
  try {
    return (getRDTHook()?.renderers?.size ?? 0) > 0;
  } catch {
    return true;
  }
}

/**
 * Those of `refs`, the `visible` ones, with an `onClick` of the app's. Read from the props React keeps on the node itself: they
 * are the last render's, while a node's fiber may be the one before it, and to tell which is a walk of the tree (`latest`).
 */
export function clickedOf(refs: readonly Element[], visible: (node: number) => boolean): number[] {
  if (!hasRenderer()) return [];
  return refs.flatMap((el, i) => {
    if (!visible(i)) return [];
    const key = Object.keys(el).find((k) => /^__react(?:Props|EventHandlers)\$/.test(k));
    const props = key && (el as unknown as Record<string, { onClick?: unknown } | null>)[key];
    return props && typeof props.onClick === "function" ? [i] : [];
  });
}

const latest = (f: Fiber): Fiber => {
  try {
    return getLatestFiber(f);
  } catch {
    return f;
  }
};

/** What draws part of the page: a component's fiber, or a Server Component (no fiber) and the host element it wrote. */
type Above = { fiber: Fiber } | { server: ServerOwner; at: Fiber };

/**
 * The nearest component at or above `f`, as the facts (`comps`) and the files drawn read it: a composite fiber, or the
 * Server Component that wrote a host element on the way (a layout's `<header>` above next/link's `<a>`: item 15,
 * 2026-12-06). The branch map's other half of «component» — a change inside a capitalised function — is `inComponent`
 * (src/branchmap/link.ts).
 */
function componentAbove(f: Fiber | null): Above | null {
  for (let x = f; x; x = x.return) {
    if (isCompositeFiber(x)) return { fiber: latest(x) };
    const server = serverOwnerOf(x);
    if (server) return { server, at: x };
  }
  return null;
}

/**
 * Every component on the page, each type once with the first fiber of it: down the tree from its roots, for one that has no element
 * under it (it gave back null, a string) is above none. `all` — nothing there is unnamed: the tree was walked whole, and no
 * Server Component is in it — those are no fibers, and one that wrote no element is named by nothing. Null — no roots known.
 */
function componentsOnPage(): { types: Map<unknown, Fiber>; all: boolean } | null {
  const types = new Map<unknown, Fiber>();
  let all = true;
  try {
    const hook = getRDTHook();
    const roots = [...hook.renderers.keys()].flatMap((r) => [...(hook.getFiberRoots?.(r) ?? [])]);
    if (!roots.length) return null;
    // Never by `return`: that of a fiber may lead to the tree of the render before, with other siblings.
    const next: Fiber[] = roots.map((r) => r.current);
    let left = MAX_FIBERS;
    for (let f = next.pop(); f; f = next.pop()) {
      if (!left--) return { types, all: false };
      const type = f.type as unknown;
      // The cheap question first: most fibers are elements and texts.
      if (type && typeof type !== "string" && !types.has(type) && isCompositeFiber(f))
        types.set(type, f);
      if (all && (serverOwnerOf(f) || f._debugInfo?.some((i) => i.name))) all = false;
      if (f.sibling) next.push(f.sibling);
      if (f.child) next.push(f.child);
    }
  } catch {
    return null;
  }
  return { types, all };
}

/** Masked props by the props object React keeps: unchanged props are not masked again. */
const maskedProps = new WeakMap<object, { [key: string]: Json }>();

function propsOf(f: Fiber, now: number): { [key: string]: Json } {
  const raw = (f.memoizedProps ?? {}) as Record<string, unknown>;
  const have = maskedProps.get(raw);
  if (have) return have;
  const { children: _children, ...rest } = raw;
  const masked = maskValue(rest, now, currentOwn());
  const props = masked && typeof masked === "object" && !Array.isArray(masked) ? masked : {};
  const size = JSON.stringify(props).length;
  const out = size > MAX_PROPS ? { [PROPS_CUT]: size } : props;
  maskedProps.set(raw, out);
  return out;
}

/** Where a component's body is, per component type (the same for every instance); null — none. */
const definitions = new WeakMap<object, StackFrame | null>();

function definitionOf(f: Fiber): StackFrame | null {
  const type = f.type as unknown;
  const key = typeof type === "function" || (typeof type === "object" && type) ? type : null;
  if (key && definitions.has(key)) return definitions.get(key) ?? null;
  let frame: StackFrame | null = null;
  try {
    frame = getDefinitionFrameFromOwnedChild(f);
  } catch {
    // no owned child with a debug stack
  }
  // A miss is not cached: an instance that owns no element yet may own one later.
  if (key && frame) definitions.set(key, frame);
  return frame;
}

/** What is drawn inside these has no box or no node of its own in a snapshot: it is on the page with them. */
const WHOLE = /^(?:svg|select)$/i;

/** The code that made an element, by the stack React keeps of it, the nearest first. */
function madeBy(stack: object): StackFrame[] {
  const frames = parseStack(String((stack as Error).stack));
  // The first is React's own function that makes the element; a stack that came from the server is without it.
  return frames.slice(SERVER_FRAME.test(frames[0]?.fileName ?? "") ? 0 : 1);
}

const stackOf = (f: Fiber): object | null => {
  const stack = (f as { _debugStack?: unknown })._debugStack;
  return stack && typeof stack === "object" ? stack : null;
};

/** The app's own code wrote the component there; of one React made itself (what `memo` holds) — the one it made it of. */
function putByApp(fiber: Fiber): boolean {
  let f: Fiber | null = fiber;
  while (f && !stackOf(f)) f = f.return;
  const stack = f && stackOf(f);
  try {
    const at = stack && madeBy(stack)[0];
    return !!at && isAppFrame(at);
  } catch {
    return false;
  }
}

/** Where the JSX of a fiber is written, by the stack React keeps of it: an element kept between renders is read once. */
const written = new WeakMap<object, StackFrame | null>();

function writtenAt(f: Fiber): StackFrame | null {
  const stack = stackOf(f);
  if (!stack) return null;
  const known = written.get(stack);
  if (known !== undefined) return known;
  let frame: StackFrame | null = null;
  try {
    frame = madeBy(stack).find(isAppFrame) ?? null;
  } catch {
    // a stack this parser does not read
  }
  written.set(stack, frame);
  return frame;
}

/** Frames of the app itself: not the agent, not dependencies prebundled by the dev server. */
const isAppFrame = (fr: StackFrame): boolean => {
  const file = fr.fileName ?? "";
  return (
    file !== "" &&
    !file.includes(AGENT_SCRIPT_PATH) &&
    !/\/node_modules\/|\/\.vite\/deps\/|\/@vite\/|\/@react-refresh|^native|<anonymous>/.test(file)
  );
};

/**
 * A symbolicated frame as a SourceRef: the file as served (origin and Vite's `?t=` dropped). A
 * source map names its sources relative to the module (`sources: ["BudgetSummary.tsx"]`), so a
 * relative name is resolved against the generated frame's file, never against the page.
 */
function sourceRef(fr: StackFrame, generated?: string): SourceRef | null {
  if (!fr.fileName || !fr.lineNumber) return null;
  let file = fr.fileName;
  try {
    const u = new URL(file, generated ?? location.href);
    file = u.origin === location.origin ? u.pathname : u.href;
  } catch {
    // a bare path from the source map stays as it is
  }
  return {
    file,
    line: fr.lineNumber,
    ...(fr.columnNumber ? { column: fr.columnNumber } : {}),
    ...(fr.functionName ? { fn: fr.functionName } : {}),
  };
}

/** A frame no source map was read for: its line is the served file's. */
function asServed(fr: StackFrame): SourceRef | null {
  const src = sourceRef(fr);
  return src && { ...src, unmapped: true };
}

/** A module the page can fetch (and so its source map): http(s), as the page resolves its name. */
function fetchable(file: string | undefined): boolean {
  if (!file) return false;
  try {
    const { protocol } = new URL(file, location.href);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * A Server Component's place: the server's chunk only the version's proxy reads (AGENT_SOURCE_PATH, src/proxy/server-source.ts);
 * null — none known.
 */
function serverPlace(fr: StackFrame): Promise<SourceRef | null> {
  const q = new URLSearchParams({
    file: fr.fileName ?? "",
    line: String(fr.lineNumber ?? 0),
    column: String(fr.columnNumber ?? 0),
  });
  return nativeFetch(`${AGENT_SOURCE_PATH}?${q}`)
    .then((r) => (r.ok ? (r.json() as Promise<SourceRef | null>) : null))
    .then((s) => (s && fr.functionName ? { ...s, fn: fr.functionName } : s))
    .catch(() => null);
}

/**
 * A Service Worker controls this document: its cache can answer a
 * request without the network — the wrappers see it, the proxy does not.
 */
function controlled(): boolean {
  try {
    return !!navigator.serviceWorker?.controller;
  } catch {
    return false;
  }
}

/** Of the components on the page, those of no type in `placed`, by their names. */
function unplacedOf(
  { types, all }: NonNullable<ReturnType<typeof componentsOnPage>>,
  placed: ReadonlySet<unknown>,
): Unplaced {
  const names = new Map<string, Unplaced["names"][number]>();
  for (const [type, f] of types) {
    const name = placed.has(type) ? null : getDisplayName(type);
    if (!name) continue;
    const told = { name, ...(putByApp(f) ? {} : { byLibrary: true as const }) };
    names.set(JSON.stringify(told), told);
  }
  return { names: [...names.values()], ...(all ? { all } : {}) };
}

export class ReactFacts {
  /**
   * @param told each request this document starts, with the code that
   *   made it, as soon as that is known — a request that changes nothing on screen does not wait for
   *   the next snapshot's facts. It must not throw into the page (it posts a message).
   */
  constructor(private readonly told?: (o: RequestOrigin) => void) {}

  /** The requests started, each with who made it, worked out from its stack (once per place). */
  private log: Array<Promise<RequestOrigin>> = [];
  /** Requests past the version's proxy, so far in this document. */
  private cross: CrossOrigin = { local: 0, remote: 0, origins: [] };
  /** Realtime channels and workers opened so far in this document (FrontFacts.channels). */
  private channels = 0;
  /** Symbolicated frames by «file:line:col» of the generated code. */
  private mapped = new Map<string, Promise<SourceRef | null>>();

  /** A request started (the fetch / XHR wrapper); `raw` — the stack where it was made. */
  request(r: Started, raw: string | undefined): void {
    let url: URL;
    try {
      url = new URL(r.url, location.href);
    } catch {
      return;
    }
    // Only this origin's requests go through the version's proxy; the others are counted.
    const kind = crossOriginKind(url, new URL(location.href));
    if (kind) {
      this.cross[kind]++;
      const { origins } = this.cross;
      if (kind === "local" && origins.length < MAX_ORIGINS && !origins.includes(url.origin))
        origins.push(url.origin);
      return;
    }
    if (url.origin !== location.origin) return;
    const origin = this.origin(r, url, realNow(), raw);
    this.log.push(origin);
    if (this.log.length > MAX_REQUESTS) this.log.shift();
    const { told } = this;
    if (told) void origin.then(told).catch(() => {});
  }

  /**
   * The page opened a realtime channel or a worker (the network wrapper): counted, not logged —
   * when the app's own code opened it (`raw` — the stack of the construction). The dev server's
   * client (Vite's HMR socket from `/@vite/client`) and dependencies alone are not the page's data.
   */
  channel(raw: string | undefined): void {
    if (raw && !parseStack(raw).some(isAppFrame)) return;
    this.channels++;
  }

  private symbolicate(fr: StackFrame): Promise<SourceRef | null> {
    const server = SERVER_FRAME.test(fr.fileName ?? "");
    // A module with no address to fetch its map from (Next's `webpack-internal:///…`, a real project,
    // item 7b): bippy would fetch it anyway with the fetch it is given — an error in the page's console
    // per place in the code. The place stays as the stack names it.
    if (!server && !fetchable(fr.fileName)) return Promise.resolve(asServed(fr));
    const key = `${fr.fileName}:${fr.lineNumber}:${fr.columnNumber}`;
    let p = this.mapped.get(key);
    if (!p) {
      if (this.mapped.size >= MAX_MAPPED) this.mapped.clear();
      p = server
        ? serverPlace(fr)
        : symbolicateStack([fr], true, nativeFetch)
            .then(([s]) => (s?.isSymbolicated ? sourceRef(s, fr.fileName) : asServed(fr)))
            .catch(() => asServed(fr));
      this.mapped.set(key, p);
    }
    return p;
  }

  /**
   * A request's origin: the app's frames of its stack `raw`, mapped to the source. Never rejects —
   * it is worked out as the request starts, whether anyone reads it or not.
   */
  private async origin(
    { method, beacon }: Started,
    url: URL,
    t: number,
    raw?: string,
  ): Promise<RequestOrigin> {
    let frames: StackFrame[] = [];
    try {
      frames = raw ? parseStack(raw).filter(isAppFrame).slice(0, MAX_FRAMES) : [];
    } catch {
      // a stack this parser does not read: no frames
    }
    const stack = (await Promise.all(frames.map((f) => this.symbolicate(f)))).filter(
      (s): s is SourceRef => s !== null,
    );
    return {
      method,
      path: url.pathname,
      query: canonicalQuery(url.search, t, currentOwn()),
      t,
      stack,
      ...(beacon ? { beacon: true as const } : {}),
    };
  }

  /**
   * Where the elements a person has before them are written in the app's code: those of `refs` that are `visible` and all that
   * draws them, host elements and components alike. The fiber tree is read now, sources are mapped afterwards. A place no
   * source map leads to the source of is not told: its line is of another text. `nodes` — where each drawing of it begins: the node of
   * an element, the outermost nodes of a component.
   */
  async written(
    refs: readonly Element[],
    visible: (node: number) => boolean,
  ): Promise<WrittenPlace[]> {
    const frames = new Map<string, { fr: StackFrame; nodes: number[] }>();
    const walked = new Set<Fiber>();
    const read = (el: Element, node: number) => {
      const own = fiberOf(el);
      // Up to the element around it every component draws this one too: a fragment has several outermost nodes.
      let outermost = true;
      for (let f = own; f && (outermost || !walked.has(f)); f = f.return) {
        if (f !== own && typeof f.type === "string") outermost = false;
        walked.add(f);
        const fr = writtenAt(f);
        if (!fr) continue;
        const key = `${fr.fileName}:${fr.lineNumber}:${fr.columnNumber}`;
        const at = frames.get(key) ?? { fr, nodes: [] };
        frames.set(key, at);
        if (at.nodes.length < MAX_PLACE_NODES && at.nodes.at(-1) !== node) at.nodes.push(node);
      }
    };
    if (hasRenderer())
      refs.forEach((el, i) => {
        if (!visible(i)) return;
        read(el, i);
        if (WHOLE.test(el.tagName)) for (const inner of el.querySelectorAll("*")) read(inner, i);
      });
    const places = [...frames.values()].slice(0, MAX_PLACES).map(async ({ fr, nodes }) => {
      const src = await this.symbolicate(fr);
      if (!src || src.unmapped || !src.file.startsWith("/")) return [];
      const { file, line, column } = src;
      // The proxy counts the columns from 1 (`SourcePlace`), a source map from 0.
      const from = SERVER_FRAME.test(fr.fileName ?? "") ? 1 : 0;
      return [{ file, line, ...(column === undefined ? {} : { column: column - from }), nodes }];
    });
    return (await Promise.all(places)).flat();
  }

  /**
   * The facts of snapshot `seq`, whose elements are `refs`. The fiber tree is read now, while it
   * is what the snapshot shows; sources are mapped afterwards (cached per place in the code).
   */
  async collect(seq: number, refs: readonly Element[]): Promise<FrontFacts> {
    const now = pageNow();
    const comps: CompFact[] = [];
    const index = new Map<Fiber, number>();
    const pending: Array<Promise<void>> = [];
    let found = false;
    let debug = false;

    /** A component in the facts, its place mapped afterwards. */
    const push = (comp: CompFact, frame: StackFrame | null): number => {
      comps.push(comp);
      if (frame) {
        debug = true;
        pending.push(
          this.symbolicate(frame).then((s) => {
            comp.src = s;
          }),
        );
      }
      return comps.length - 1;
    };

    let cut = false;
    const over = () => {
      cut = true;
      return -1;
    };
    /** The types of the components whose file is known by now. */
    const placed = () =>
      new Set(
        [...index].flatMap(([f, i]) => (comps[i]?.src?.file.startsWith("/") ? [f.type] : [])),
      );
    const add = (f: Fiber): number => {
      const have = index.get(f) ?? (f.alternate ? index.get(f.alternate) : undefined);
      if (have !== undefined) return have;
      if (comps.length >= MAX_COMPS) return over();
      const parent = addAbove(componentAbove(f.return));
      const comp = {
        parent,
        name: getDisplayName(f.type) || "Anonymous",
        props: propsOf(f, now),
        src: null,
      };
      const i = push(comp, definitionOf(f));
      index.set(f, i);
      return i;
    };

    // A Server Component is one per render: the same owner object for every element it wrote. Its parent is the first
    // component above the first of its elements seen that it did not write itself; -1 while it is being added (a loop of
    // owners ends there).
    const servers = new Map<ServerOwner, number>();
    const addServer = (o: ServerOwner, f: Fiber): number => {
      const have = servers.get(o);
      if (have !== undefined) return have;
      if (comps.length >= MAX_COMPS) return over();
      servers.set(o, -1);
      let above = componentAbove(f.return);
      while (above && "server" in above && above.server === o)
        above = componentAbove(above.at.return);
      const i = push(
        { parent: addAbove(above), name: o.name, props: {}, src: null },
        serverFrameOf(o),
      );
      servers.set(o, i);
      return i;
    };

    const addAbove = (a: Above | null): number =>
      !a ? -1 : "fiber" in a ? add(a.fiber) : addServer(a.server, a.at);

    const react = hasRenderer();
    const owner = refs.map((el) => {
      const f = react ? fiberOf(el) : null;
      if (!f) return -1;
      found = true;
      return addAbove(componentAbove(f));
    });

    const onPage = react ? componentsOnPage() : null;
    const requests = await Promise.all(this.log);
    await Promise.all(pending);
    const crossOrigin = { ...this.cross, origins: [...this.cross.origins] };
    return {
      seq,
      react: !found ? "none" : debug ? "dev" : "prod",
      comps,
      ...(cut ? { cut: true as const } : {}),
      ...(onPage ? { unplaced: unplacedOf(onPage, placed()) } : {}),
      owner,
      requests,
      crossOrigin,
      channels: this.channels,
      serviceWorker: controlled(),
    };
  }
}
