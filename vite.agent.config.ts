// The in-page agent: one self-contained script the proxy injects into both versions.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { agentSourceNotices, thirdPartyNotices } from "./scripts/third-party-notices.ts";

const root = fileURLToPath(new URL(".", import.meta.url));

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
