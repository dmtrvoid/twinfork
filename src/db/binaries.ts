// Locates the platform-specific `embedded-postgres` binaries and makes sure they're actually
// runnable. Two things npm may have skipped:
//  - the postinstall script that restores the dylib symlinks (npm 11 sometimes doesn't run
//    install scripts);
//  - the executable bit, if the package ever ships it stripped (e.g. some tarball extractors).
// Both fixes are idempotent, so calling this on every init/start is cheap and safe.

import { chmodSync, existsSync, lstatSync, readFileSync, statSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";

export interface PgBinaries {
  initdb: string;
  pgCtl: string;
  postgres: string;
}

const PLATFORM_PACKAGES: Record<string, Partial<Record<string, string>>> = {
  darwin: { arm64: "darwin-arm64", x64: "darwin-x64" },
  linux: { arm64: "linux-arm64", x64: "linux-x64" },
};

/** Resolves the bundled `initdb`/`pg_ctl`/`postgres` binaries for the current platform. */
export function resolveBinaries(): PgBinaries {
  const platformPackages = PLATFORM_PACKAGES[process.platform];
  const name = platformPackages?.[process.arch];
  if (!name) {
    throw new Error(
      `embedded-postgres has no binaries for "${process.platform}-${process.arch}" ` +
        `(supported: ${Object.entries(PLATFORM_PACKAGES)
          .flatMap(([p, archs]) => Object.keys(archs).map((a) => `${p}-${a}`))
          .join(", ")})`,
    );
  }

  const pkgName = `@embedded-postgres/${name}`;
  const require = createRequire(import.meta.url);
  // `${pkgName}/package.json` can't be resolved directly: the platform package's own
  // package.json declares an "exports" map with only its main entry, so Node refuses any other
  // subpath (including "./package.json"). Resolve the entry file instead
  // and walk up to the nearest package.json that actually names this package.
  const entryFile = require.resolve(pkgName);
  const pkgRoot = findPackageRoot(entryFile, pkgName);
  const nativeDir = join(pkgRoot, "native");

  hydrateSymlinks(nativeDir);

  const bin = (file: string): string => {
    const p = join(nativeDir, "bin", file);
    ensureExecutable(p);
    return p;
  };
  return { initdb: bin("initdb"), pgCtl: bin("pg_ctl"), postgres: bin("postgres") };
}

/** Walks up from a resolved entry file to the package.json that declares `name: pkgName`. */
function findPackageRoot(entryFile: string, pkgName: string): string {
  let dir = dirname(entryFile);
  while (true) {
    const candidate = join(dir, "package.json");
    if (existsSync(candidate)) {
      try {
        const { name } = JSON.parse(readFileSync(candidate, "utf8")) as { name?: string };
        if (name === pkgName) return dir;
      } catch {
        // Not the package.json we're after; keep walking up.
      }
    }
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`could not find the package root of "${pkgName}" above "${entryFile}"`);
    }
    dir = parent;
  }
}

interface SymlinkEntry {
  source: string;
  target: string;
}

/**
 * Recreates the dylib symlinks listed in `native/pg-symlinks.json` (the package's own
 * postinstall does the same via `scripts/hydrate-symlinks.js`). Skips any entry whose target
 * already exists — including a dangling symlink, which `existsSync` wouldn't catch on its own.
 */
function hydrateSymlinks(nativeDir: string): void {
  const symlinksPath = join(nativeDir, "pg-symlinks.json");
  const pkgRoot = dirname(nativeDir);
  let entries: SymlinkEntry[];
  try {
    entries = JSON.parse(readFileSync(symlinksPath, "utf8"));
  } catch {
    return;
  }
  for (const { source, target } of entries) {
    const targetAbs = join(pkgRoot, target);
    if (pathExists(targetAbs)) continue;
    const sourceAbs = join(pkgRoot, source);
    const relSource = relative(dirname(targetAbs), sourceAbs);
    try {
      symlinkSync(relSource, targetAbs);
    } catch {
      // Created concurrently by another process, or the filesystem disallows it; either way
      // there's nothing more we can do here — the binary itself will fail to load if it matters.
    }
  }
}

function pathExists(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function ensureExecutable(p: string): void {
  const EXEC_BITS = 0o111;
  const stat = statSync(p);
  if ((stat.mode & EXEC_BITS) !== EXEC_BITS) {
    chmodSync(p, stat.mode | EXEC_BITS);
  }
}
