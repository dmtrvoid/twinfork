// The version of this package, read from its own `package.json` (`src/` and `dist/` both sit one folder below it).
// A leaf: the command `--version` and the install hint of an adapter say the same one.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function packageVersion(): string {
  const text = readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8");
  return String((JSON.parse(text) as { version?: unknown }).version ?? "unknown");
}
