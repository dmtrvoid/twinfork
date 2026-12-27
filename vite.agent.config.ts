// The in-page agent: one self-contained script the proxy injects into both versions.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build, defineConfig } from "vite";
import { agentSourceNotices, thirdPartyNotices } from "./scripts/third-party-notices.ts";

const root = fileURLToPath(new URL(".", import.meta.url));

/** `src/agent/sheets-fence-early.ts` as one script. */
export async function sheetsFence(): Promise<string> {
  const out = await build({
    configFile: false,
    logLevel: "warn",
    build: {
      write: false,
      minify: false,
      lib: {
        entry: fileURLToPath(new URL("./src/agent/sheets-fence-early.ts", import.meta.url)),
        formats: ["iife"],
        name: "TwinforkSheetsFence",
      },
    },
  });
  const [made] = [out].flat() as Array<{ output: Array<{ code?: string }> }>;
  const code = made?.output[0]?.code;
  if (!code) throw new Error("the fence script was not built");
  return code;
}

export default defineConfig({
  plugins: [
    thirdPartyNotices({ sources: () => agentSourceNotices(root) }),
    {
      // The kind colours of the portal's CSS are copied into src/agent/palette.ts: written from the
      // CSS before every agent build, so the bundle never carries a stale copy.
      name: "twinfork-palette-sync",
      buildStart() {
        execFileSync(
          process.execPath,
          [fileURLToPath(new URL("./scripts/palette-sync.ts", import.meta.url))],
          {
            stdio: "inherit",
          },
        );
      },
    },
    {
      // The fence of the person's Google Sheets, beside the agent: a script of its own for pages whose code runs first.
      name: "twinfork-sheets-fence",
      async generateBundle() {
        this.emitFile({ type: "asset", fileName: "sheets-fence.js", source: await sheetsFence() });
      },
    },
  ],
  // bippy imports React for a hook the agent does not use; the page's React stays the page's.
  resolve: {
    alias: { react: fileURLToPath(new URL("./src/agent/react-shim.ts", import.meta.url)) },
  },
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/agent/agent.ts", import.meta.url)),
      formats: ["iife"],
      name: "TwinforkAgent",
      fileName: () => "agent.js",
    },
    outDir: fileURLToPath(new URL("./dist/agent", import.meta.url)),
    emptyOutDir: true,
    minify: false,
  },
});
