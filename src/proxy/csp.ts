// Does a page's Content-Security-Policy stop the agent's script? The
// proxy injects `<script src="/__twinfork/agent.js" data-twinfork-config="…">`: the config is an
// attribute, not an inline script, and the script comes from the page's own origin (the proxy), so
// `script-src 'self'` lets it run and 'unsafe-inline' does not matter. What still stops it: a script
// directive that names no source covering the proxy's origin (`'none'`, only other hosts), and
// 'strict-dynamic', which makes browsers ignore 'self' and host lists — a parser-inserted script
// without the page's nonce does not run. A nonce or a hash alone does not stop it (they only
// matter for inline code). Said to the person as the likely reason the version is silent; the
// proxy does not change the project's policy.

/** The directive that governs `<script>` elements, most specific first. */
const SCRIPT_DIRECTIVES = ["script-src-elem", "script-src", "default-src"];

/**
 * Sources that cover the proxy's origin (http, same host and port as the page). A host-source that
 * names some other address does not; one that happens to name the proxy's own (`localhost:*`) is
 * not recognised either — the diagnosis only appears for a version that is already silent.
 */
const COVERS_OWN_ORIGIN = new Set(["'self'", "*", "http:"]);

function policyBlocks(policy: string): boolean {
  const directives = new Map<string, string[]>();
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (!name) continue;
    const key = name.toLowerCase();
    // The first occurrence wins, as browsers do.
    if (!directives.has(key))
      directives.set(
        key,
        sources.map((s) => s.toLowerCase()),
      );
  }
  const name = SCRIPT_DIRECTIVES.find((d) => directives.has(d));
  if (!name) return false;
  const sources = directives.get(name) ?? [];
  if (sources.includes("'strict-dynamic'")) return true;
  return !sources.some((s) => COVERS_OWN_ORIGIN.has(s));
}

/** True when any of the policies (one header, comma-joined, or several) stops the agent script. */
export function blocksAgentScript(header: string | string[] | undefined): boolean {
  if (!header) return false;
  return [header]
    .flat()
    .flatMap((h) => h.split(","))
    .some((p) => policyBlocks(p));
}

// --- <meta http-equiv="Content-Security-Policy"> ---------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(value: string): string {
  return value.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
    if (dec || hex) return String.fromCodePoint(Number.parseInt(dec ?? hex, dec ? 10 : 16));
    return ENTITIES[String(name).toLowerCase()] ?? whole;
  });
}

/** The value of attribute `name` in the text of a tag, or null: any quotes, any case, any order. */
function attribute(tag: string, name: string): string | null {
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of tag.matchAll(re)) {
    if (m[1]?.toLowerCase() === name) return decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return null;
}

/**
 * The policies a page sets with `<meta http-equiv="Content-Security-Policy">` in front of the agent —
 * `before`, the text in front of its place (inject.ts: the end of `<head>`, else the start of the
 * page): a policy holds for the scripts after it only. Comments and `<template>` are not the
 * document. `frame-ancestors` is dropped: a browser ignores it in a `<meta>`.
 */
export function metaPolicies(before: string): string[] {
  const head = before
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<template[\s\S]*?(?:<\/template\s*>|$)/gi, "");
  const found: string[] = [];
  for (const tag of head.matchAll(/<meta(?=[\s/>])([^>]*)>/gi)) {
    const text = tag[1] ?? "";
    if (attribute(text, "http-equiv")?.trim().toLowerCase() !== "content-security-policy") continue;
    const policy = (attribute(text, "content") ?? "")
      .split(";")
      .filter((d) => d.trim() && d.trim().split(/\s+/)[0]?.toLowerCase() !== "frame-ancestors")
      .join(";")
      .trim();
    if (policy) found.push(policy);
  }
  return found;
}
