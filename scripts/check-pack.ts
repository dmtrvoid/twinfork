// What a person gets from `npm install twinfork`, checked on the real tarball (no registry, no publish):
//   npm run check:pack
// `prepack` (a clean build: `dist` is removed first) → `npm pack` into a temporary folder → install the tarball into a fresh temporary project →
// run the installed binary: `--version`, then `init --yes` in a throwaway git repository. It starts no
// daemon and no Postgres, gives the binary a HOME and a cache folder of its own (never ~/.twinfork or the
// person's stand), and removes everything it made. It needs the network for the install, so it is no part
// of `npm test`; `prepublishOnly` runs it.
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** The environment of a child without what describes our own `npm run` — the list of `INVOCATION`, src/env.ts. */
function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env))
    if (!/^(npm_|INIT_CWD$|PWD$|OLDPWD$|_$)/i.test(k)) env[k] = v;
  return { ...env, ...extra };
}

function run(cmd: string, args: string[], cwd: string, env = cleanEnv()) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8" });
  return { code: r.status ?? 1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

const STALE = "check-pack-stale.js";

class Failure extends Error {}

function must(cmd: string, args: string[], cwd: string, env = cleanEnv()): string {
  const r = run(cmd, args, cwd, env);
  if (r.code !== 0) {
    throw new Failure(`${cmd} ${args.join(" ")} exited ${r.code}:\n${r.out.trim()}`);
  }
  return r.out;
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Failure(message);
}

let step = 0;
function ok(what: string): void {
  console.log(`ok ${String(++step).padStart(2)}  ${what}`);
}

/** Processes whose command line mentions `dir`. */
function leftovers(dir: string): string[] {
  const out = execFileSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" });
  return out.split("\n").filter((l) => l.includes(dir) && !/\bps -axo\b/.test(l));
}

function main(): void {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string };
  // `prepack` removes `dist`: a portal or a stand running from it would lose its files.
  const running = leftovers(join(ROOT, "dist"));
  check(running.length === 0, `stop what runs from this dist first:\n${running.join("\n")}`);
  const tmp = mkdtempSync(join(tmpdir(), "twinfork-check-pack-"));
  try {
    // What an older build left in `dist` (a module renamed since) must not ship: `tsc` never removes it, `prepack` does.
    mkdirSync(join(ROOT, "dist"), { recursive: true });
    writeFileSync(join(ROOT, "dist", STALE), "");
    must("npm", ["run", "prepack", "--silent"], ROOT);
    ok("prepack: a clean build");

    const packDir = join(tmp, "pack");
    mkdirSync(packDir);
    const packed = JSON.parse(
      must("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", packDir], ROOT),
    ) as { filename: string; files: { path: string }[] }[];
    const entry = packed[0];
    check(entry, "npm pack printed no result");
    const paths = entry.files.map((f) => f.path);
    ok(`npm pack: ${entry.filename}, ${paths.length} files`);

    for (const required of [
      "CHANGELOG.md",
      "LICENSE",
      "LICENSE-FREE-TRIAL",
      "NOTICE",
      "dist/cli.js",
      "dist/portal/app/THIRD_PARTY_NOTICES.txt",
      "dist/agent/THIRD_PARTY_NOTICES.txt",
    ]) {
      check(paths.includes(required), `the tarball has no ${required}`);
    }
    check(!paths.includes(`dist/${STALE}`), "the tarball ships a file an older build left in dist");
    const maps = paths.filter((p) => p.endsWith(".map"));
    check(maps.length === 0, `the tarball ships source maps: ${maps.slice(0, 3).join(", ")} …`);
    ok(
      "tarball has CHANGELOG.md, LICENSE, LICENSE-FREE-TRIAL, NOTICE, both THIRD_PARTY_NOTICES.txt, no .map files and no leftovers",
    );

    const project = join(tmp, "install");
    mkdirSync(project);
    writeFileSync(
      join(project, "package.json"),
      JSON.stringify({ name: "check-pack-install", version: "1.0.0", private: true }),
    );
    must(
      "npm",
      ["install", join(packDir, entry.filename), "--no-audit", "--no-fund", "--loglevel=error"],
      project,
    );
    const bin = join(project, "node_modules", ".bin", "twinfork");
    check(existsSync(bin), "the install made no twinfork binary");
    ok("npm install of the tarball into a fresh project");

    // The binary gets a home and a cache of its own: ~/.twinfork, ~/.cache/twinfork stay untouched.
    const home = join(tmp, "home");
    const cache = join(tmp, "cache");
    mkdirSync(home);
    mkdirSync(cache);
    const env = cleanEnv({ HOME: home, XDG_CACHE_HOME: cache, CI: "1" });

    const version = must(bin, ["--version"], project, env).trim();
    check(
      version === pkg.version,
      `--version printed “${version}”, package.json says ${pkg.version}`,
    );
    ok(`twinfork --version = ${version}`);

    const repo = join(tmp, "repo");
    mkdirSync(repo);
    writeFileSync(
      join(repo, "package.json"),
      JSON.stringify(
        { name: "tiny-app", version: "1.0.0", private: true, scripts: { start: "node server.js" } },
        null,
        2,
      ),
    );
    writeFileSync(
      join(repo, "server.js"),
      'import { createServer } from "node:http";\ncreateServer((_q, r) => r.end("hi")).listen(Number(process.env.PORT || 3000));\n',
    );
    must("git", ["init", "-q", "-b", "main"], repo, env);
    must("git", ["add", "-A"], repo, env);
    must(
      "git",
      ["-c", "user.name=check", "-c", "user.email=check@example.com", "commit", "-qm", "init"],
      repo,
      env,
    );
    ok("throwaway git repository made (a Node app, no dependencies)");

    const init = run(bin, ["init", "--yes"], repo, env);
    check(init.code === 0, `init --yes exited ${init.code}:\n${init.out.trim()}`);
    check(
      /Wrote .*\.twinfork\/config\.yml\./.test(init.out),
      `init --yes did not say it wrote the config:\n${init.out.trim()}`,
    );
    check(
      existsSync(join(repo, ".twinfork", "config.yml")),
      "init --yes wrote no .twinfork/config.yml",
    );
    ok("twinfork init --yes: exit 0, “Wrote …/.twinfork/config.yml.”, the file is there");

    // Nothing outside `.twinfork/` changed (the product's own .gitignore for its state sits inside it).
    const status = must("git", ["status", "--porcelain", "--untracked-files=all"], repo, env)
      .split("\n")
      .filter(Boolean);
    const outside = status.filter((l) => !l.slice(3).startsWith(".twinfork/"));
    check(
      outside.length === 0,
      `git status shows changes outside .twinfork/: ${outside.join("; ")}`,
    );
    ok(`init --yes touched only .twinfork/ (${status.length} paths in git status, all inside it)`);

    check(
      readdirSync(home).length === 0 && readdirSync(cache).length === 0,
      "init --yes left state in its HOME or cache folder",
    );
    const stray = leftovers(tmp);
    check(stray.length === 0, `processes left behind:\n${stray.join("\n")}`);
    ok("no state in HOME or cache, no processes left");
  } finally {
    rmSync(join(ROOT, "dist", STALE), { force: true });
    rmSync(tmp, { recursive: true, force: true });
  }
  check(!existsSync(tmp), `the temporary folder ${tmp} is still there`);
  ok("temporary folder removed");
}

try {
  main();
  console.log("check:pack passed");
} catch (e) {
  if (!(e instanceof Failure)) throw e;
  console.error(`FAIL  ${e.message}`);
  process.exit(1);
}
