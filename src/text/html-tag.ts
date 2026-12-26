// The attributes of a tag read off the text of a page, where there is no DOM: a policy in a `<meta>` (src/proxy/csp.ts), the
// fields of a sign-in form (src/web-service.ts). A leaf.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(value: string): string {
  return value.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
    if (dec || hex) return String.fromCodePoint(Number.parseInt(dec ?? hex, dec ? 10 : 16));
    return ENTITIES[String(name).toLowerCase()] ?? whole;
  });
}

/** The value of attribute `name` in the text of a tag ("" — named with no value), or null: any quotes, any case, any order. */
export function attribute(tag: string, name: string): string | null {
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of tag.matchAll(re)) {
    if (m[1]?.toLowerCase() === name) return decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return null;
}
