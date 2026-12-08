import { afterEach, describe, expect, it, vi } from "vitest";

// config.ts reads the env var when it is first imported, so each test re-imports it fresh
async function loadConfig() {
  vi.resetModules();
  return import("@/lib/sync/config");
}

describe("roomUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("defaults to the local wrangler dev relay", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", undefined);
    const { roomUrl } = await loadConfig();
    expect(roomUrl("abc-123")).toBe("ws://localhost:8787/rooms/abc-123");
  });

  it("uses NEXT_PUBLIC_RELAY_URL when set", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", "wss://relay.example.com");
    const { roomUrl } = await loadConfig();
    expect(roomUrl("abc-123")).toBe("wss://relay.example.com/rooms/abc-123");
  });

  it("encodes the id so it can't change the path", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", undefined);
    const { roomUrl } = await loadConfig();
    expect(roomUrl("a/b?c")).toBe("ws://localhost:8787/rooms/a%2Fb%3Fc");
  });
});
