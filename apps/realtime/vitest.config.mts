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
        extends: true, // inherit the alias
        test: { name: "core", environment: "node", include: ["tests/core/**/*.test.ts"] },
      },
      {
        extends: true,
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./wrangler.jsonc" },
            // the tests connect from localhost; don't depend on the gitignored .dev.vars
            miniflare: { bindings: { ALLOWED_ORIGINS: "http://localhost:3000" } },
          }),
        ],
        test: { name: "cloudflare", include: ["tests/cloudflare/**/*.test.ts"] },
      },
    ],
  },
});
