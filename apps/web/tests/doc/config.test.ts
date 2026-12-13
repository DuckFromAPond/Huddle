import { afterEach, describe, expect, it, vi } from "vitest";
import { roomUrl } from "@/lib/sync/config";

describe("roomUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("defaults to the local wrangler dev relay", () => {
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", undefined);
    expect(roomUrl("abc-123")).toBe("ws://localhost:8787/rooms/abc-123");
  });

  it("uses NEXT_PUBLIC_RELAY_URL when set", () => {
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", "wss://relay.example.com");
    expect(roomUrl("abc-123")).toBe("wss://relay.example.com/rooms/abc-123");
  });

  it("encodes the id so it can't change the path", () => {
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", undefined);
    expect(roomUrl("a/b?c")).toBe("ws://localhost:8787/rooms/a%2Fb%3Fc");
  });

  it("refuses to guess a relay in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", undefined);
    expect(() => roomUrl("abc-123")).toThrow(/NEXT_PUBLIC_RELAY_URL/);
  });

  it("refuses an unencrypted relay in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_RELAY_URL", "ws://relay.example.com");
    expect(() => roomUrl("abc-123")).toThrow(/wss/);
  });
});
