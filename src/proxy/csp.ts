// Does a page's Content-Security-Policy stop the agent's script? The
// proxy injects `<script src="/__twinfork/agent.js" data-twinfork-config="…">`: the config is an
// attribute, not an inline script, and the script comes from the page's own origin (the proxy), so
// `script-src 'self'` lets it run and 'unsafe-inline' does not matter. What still stops it: a script
// directive that names no source covering the proxy's origin (`'none'`, only other hosts), and
// 'strict-dynamic', which makes browsers ignore 'self' and host lists — a parser-inserted script
// without the page's nonce does not run. A nonce or a hash alone does not stop it (they only
// matter for inline code). A strict policy — the page's nonce and 'strict-dynamic' (Miniflux, Google's «strict CSP») — names
// its nonce: the proxy puts that nonce on its tag, the policy is not changed and the tag obeys it.
// What still stops the agent is said to the person as the likely reason the version is silent.

/** The directive that governs `<script>` elements, most specific first. */
const SCRIPT_DIRECTIVES = ["script-src-elem", "script-src", "default-src"];

/**
 * Sources that cover the proxy's origin (http, same host and port as the page). A host-source that
 * names some other address does not; one that happens to name the proxy's own (`localhost:*`) is
 * not recognised either — the diagnosis only appears for a version that is already silent.
 */
const COVERS_OWN_ORIGIN = new Set(["'self'", "*", "http:"]);

/** A policy's directives by name, their sources in lower case — a nonce keeps its own case (it is a value). */
function directivesOf(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (!name) continue;
    const key = name.toLowerCase();
    // The first occurrence wins, as browsers do.
    if (!directives.has(key))
      directives.set(
        key,
        sources.map((s) => (/^'nonce-/i.test(s) ? `'nonce-${s.slice(7)}` : s.toLowerCase())),
      );
  }
  return directives;
}

/** The sources of the directive that governs `<script>` elements; none — no such directive. */
function scriptSources(policy: string): string[] | null {
  const directives = directivesOf(policy);
  const name = SCRIPT_DIRECTIVES.find((d) => directives.has(d));
  return name ? (directives.get(name) ?? []) : null;
}

/** A nonce is base64 (or base64url): nothing else goes into our tag's attribute. */
const NONCE = /^'nonce-([A-Za-z0-9+/_=-]+)'$/;

/** The nonce our tag carries: the first a policy's script directive names; null — none. */
export function scriptNonce(policies: string | string[] | undefined): string | null {
  for (const policy of split(policies))
    for (const s of scriptSources(policy) ?? []) {
      const m = NONCE.exec(s);
      if (m?.[1]) return m[1];
    }
  return null;
}

function policyBlocks(policy: string, nonce: string | null): boolean {
  const sources = scriptSources(policy);
  if (!sources) return false;
  // Our tag carries this nonce: a policy that names it lets it run, 'strict-dynamic' or not.
  if (nonce && sources.includes(`'nonce-${nonce}'`)) return false;
  if (sources.includes("'strict-dynamic'")) return true;
  return !sources.some((s) => COVERS_OWN_ORIGIN.has(s));
}

/** One header (comma-joined policies) or several: the policies one by one. */
const split = (policies: string | string[] | undefined): string[] =>
  policies ? [policies].flat().flatMap((h) => h.split(",")) : [];

/**
 * True when any of the policies (one header, comma-joined, or several) stops the agent script, its tag carrying `nonce`
 * (`scriptNonce`; null — none).
 */
export function blocksAgentScript(
  header: string | string[] | undefined,
  nonce: string | null = null,
): boolean {
  return split(header).some((p) => policyBlocks(p, nonce));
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
