import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parse, YAMLError } from "yaml";
import { configPath } from "../state.js";
import { unreadable } from "../text/form-words.js";
import { configErrorText } from "./issues.js";
import { type Config, configSchema, reasonsOn } from "./schema.js";

export class ConfigError extends Error {}

/**
 * Top-level keys that earlier versions of `init` wrote and later ones removed (`git log -p --
 * src/config/schema.ts`): `api` (the list of API paths) and `irreversible` (the guard against
 * mirroring a payment). A config of that time still has them: they are a warning for one release, not a
 * refusal — the release after this one drops the entries and a config that still has them is refused like any
 * unknown key.
 */
export const LEGACY_KEYS: readonly string[] = ["api", "irreversible"];

export interface ParsedConfig {
  config: Config;
  /** Sentences about what the file has that is ignored; empty — nothing. */
  warnings: string[];
}

export function readConfig(text: string, where = "config.yml"): ParsedConfig {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (e) {
    const line = e instanceof YAMLError ? e.linePos?.[0].line : undefined;
    throw new ConfigError(unreadable(where, "YAML", line));
  }
  const warnings: string[] = [];
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const kept: Record<string, unknown> = { ...raw };
    for (const key of LEGACY_KEYS) {
      if (!(key in kept)) continue;
      delete kept[key];
      warnings.push(
        `${where}: the key \`${key}\` is no longer used and is ignored — delete it; the next release refuses a config that still has it.`,
      );
    }
    raw = kept;
  }
  const r = configSchema.safeParse(raw);
  if (!r.success) throw new ConfigError(configErrorText(where, raw, r.error.issues));
  return { config: r.data, warnings };
}

export const parseConfig = (text: string, where = "config.yml"): Config =>
  readConfig(text, where).config;

/**
 * What the versions run under a config, as one short word: the same for any spelling that means the same. The commands a scenario
 * may run are no part of it: one more allowed starts nothing anew.
 */
export const configStamp = ({ commands: _, ...config }: Config): string =>
  createHash("sha1").update(JSON.stringify(config)).digest("hex");

/** The config of the project; `onWarning` is told what the file has that is ignored (the CLI prints it). */
export function loadConfig(mainRoot: string, onWarning?: (warning: string) => void): Config {
  const path = configPath(mainRoot);
  if (!existsSync(path))
    throw new ConfigError(`${path} not found — run \`npx twinfork\`: its first run writes it`);
  const { config, warnings } = readConfig(readFileSync(path, "utf8"), path);
  for (const w of warnings) onWarning?.(w);
  return config;
}

/**
 * The project's reasons mode (`reasons:`, schema.ts), read anew at each ask: the person may switch it while the keeper
 * runs. A config that is missing or cannot be read is no word on it — on, the default; its own error is said where a
 * review starts (`loadConfig`).
 */
export function projectReasonsOn(mainRoot: string): boolean {
  try {
    return reasonsOn(loadConfig(mainRoot));
  } catch {
    return true;
  }
}
