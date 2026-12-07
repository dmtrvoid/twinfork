// The agent runs inside the page under review and cannot read the portal's CSS, so the kind colours
// of src/portal/app/index.css (light theme, `--kind-<kind>`, `--kind-data`, `--kind-data-ink`) are copied into
// src/agent/palette.ts. This script writes that copy from the CSS, so nobody types it twice:
//   node scripts/palette-sync.ts           — rewrite the values in palette.ts
//   node scripts/palette-sync.ts --check   — change nothing; exit 1 when palette.ts is behind the CSS
// `vite build -c vite.agent.config.ts` runs it first (vite.agent.config.ts), and palette.test.ts
// holds the checked-in copy equal to the tokens in every test run.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("..", import.meta.url);
const PALETTE = fileURLToPath(new URL("src/agent/palette.ts", root));
const CSS = fileURLToPath(new URL("src/portal/app/index.css", root));

/** The light theme's value of a token (its first declaration): «oklch(L C H)» as «L C H». */
function token(css: string, name: string): string {
  const value = css.match(new RegExp(`--${name}:\\s*oklch\\(([^)]+)\\)`))?.[1];
  if (!value) throw new Error(`palette-sync: no token --${name} in index.css`);
  return value.trim();
}

/** `palette.ts` with every kind's «L C H», the data colour and its ink taken from the CSS tokens. */
export function renderPalette(source: string, css: string): string {
  const entry = /^(\s+)(\w+): "[^"]*",$/gm;
  const block = /export const KIND: Record<[^=]*> = \{[^}]*\};/;
  const kinds = source.match(block);
  if (!kinds) throw new Error("palette-sync: no `KIND` table in palette.ts");
  const table = kinds[0].replace(
    entry,
    (_all, indent: string, kind: string) => `${indent}${kind}: "${token(css, `kind-${kind}`)}",`,
  );
  let out = source.replace(block, () => table);
  for (const [name, tok] of [
    ["DATA_COLOR", "kind-data"],
    ["DATA_INK", "kind-data-ink"],
    ["NOISE_COLOR", "muted-foreground"],
  ] as const) {
    const line = new RegExp(`^(export const ${name} = )"[^"]*";$`, "m");
    if (!line.test(out)) throw new Error(`palette-sync: no \`${name}\` in palette.ts`);
    out = out.replace(line, (_all, head: string) => `${head}"${token(css, tok)}";`);
  }
  return out;
}

/** Rewrites palette.ts when it differs from the CSS; `write: false` only reports. True — it was behind. */
export function syncPalette(write = true): boolean {
  const source = readFileSync(PALETTE, "utf8");
  const next = renderPalette(source, readFileSync(CSS, "utf8"));
  if (next === source) return false;
  if (write) writeFileSync(PALETTE, next);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const behind = syncPalette(!check);
  if (behind && check) {
    console.error("src/agent/palette.ts is behind index.css: run `node scripts/palette-sync.ts`");
    process.exit(1);
  }
  console.log(
    behind ? "src/agent/palette.ts updated from index.css" : "src/agent/palette.ts is current",
  );
}
