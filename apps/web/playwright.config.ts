import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.e2e.ts",
  use: {
    baseURL: "http://app.localhost:3000",
    reducedMotion: "reduce",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run dev",
      url: "http://localhost:3000/logo.svg",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "npm --prefix ../realtime run dev",
      port: 8787, // wait for the port; the relay's root URL may 404, which `url` would treat as not ready
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
