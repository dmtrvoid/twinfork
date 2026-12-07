// The Server Component that wrote an element (React 19 in dev, Next's App Router): what the agent reads of it. A leaf of
// react.ts, apart so that it runs without a page.
import { parseStack, type StackFrame } from "bippy/source";

/**
 * The Server Component that wrote a host element's JSX (React 19 in dev, Next's App Router: a `layout.tsx`). On the client
 * it is no fiber — no composite above the element says it (only the framework's own are there) — but React keeps it as the
 * element's owner: a plain object with its name, the environment it ran in and where (item 15, 2026-12-06: the header and
 * footer of a layout made an item on every page, keyed by no code).
 */
export interface ServerOwner {
  name: string;
  env: string;
  /** Where its JSX was called: an Error whose stack has the component's own frame (`debugStack` — the same, older Reacts). */
  debugLocation?: { stack?: string };
  debugStack?: { stack?: string };
}

/** The Server Component owning fiber `f`; null — a fiber owns it (a client component), or none is known. */
export function serverOwnerOf(f: { _debugOwner?: unknown }): ServerOwner | null {
  const o = f._debugOwner as { tag?: unknown; name?: unknown } | null | undefined;
  return o && typeof o === "object" && !("tag" in o) && typeof o.name === "string" && o.name
    ? (o as ServerOwner)
    : null;
}

/** The frame of the component's own code in its stack: the place of the JSX, in the server's chunk. */
export function serverFrameOf(o: ServerOwner): StackFrame | null {
  for (const at of [o.debugLocation, o.debugStack]) {
    if (typeof at?.stack !== "string") continue;
    try {
      const fr = parseStack(at.stack).find(
        (x) => x.functionName === o.name && x.fileName && x.lineNumber,
      );
      if (fr) return fr;
    } catch {
      // a stack this parser does not read
    }
  }
  return null;
}
