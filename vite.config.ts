// The portal: a React app built into dist/portal/app and served by the pair keeper.
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { portalSourceNotices, thirdPartyNotices } from "./scripts/third-party-notices.ts";

const app = fileURLToPath(new URL("./src/portal/app", import.meta.url));

export default defineConfig({
  root: app,
  plugins: [
    react(),
    tailwindcss(),
    // THIRD_PARTY_NOTICES.txt next to the bundle: React, Radix, lucide and the CSS packages lose their copyright lines.
    thirdPartyNotices({ sources: portalSourceNotices }),
  ],
  resolve: { alias: { "@": app } },
  build: {
    outDir: fileURLToPath(new URL("./dist/portal/app", import.meta.url)),
    emptyOutDir: true,
  },
});
