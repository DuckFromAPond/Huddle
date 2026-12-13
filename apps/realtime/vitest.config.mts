import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "core", environment: "node", include: ["tests/core/**/*.test.ts"] },
      },
      {
        extends: true,
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./wrangler.jsonc" },
            miniflare: { bindings: { ALLOWED_ORIGINS: "http://localhost:3000" } },
          }),
        ],
        test: { name: "cloudflare", include: ["tests/cloudflare/**/*.test.ts"] },
      },
    ],
  },
});
