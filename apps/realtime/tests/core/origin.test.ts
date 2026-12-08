import { describe, expect, it } from "vitest";
import { isAllowedOrigin } from "@/src/core/origin";

const ALLOWED = "https://huddle.app, http://localhost:3000";

describe("isAllowedOrigin", () => {
  it("allows a listed origin", () => {
    expect(isAllowedOrigin("https://huddle.app", ALLOWED)).toBe(true);
  });

  it("trims spaces in the list", () => {
    expect(isAllowedOrigin("http://localhost:3000", ALLOWED)).toBe(true);
  });

  it("rejects an unlisted origin", () => {
    expect(isAllowedOrigin("https://evil.example", ALLOWED)).toBe(false);
  });

  it("rejects a missing Origin header", () => {
    expect(isAllowedOrigin(null, ALLOWED)).toBe(false);
  });

  it("matches exactly, not by prefix", () => {
    expect(isAllowedOrigin("https://huddle.app.evil.example", ALLOWED)).toBe(false);
    expect(isAllowedOrigin("http://localhost:3001", ALLOWED)).toBe(false);
  });

  it("rejects everything when the list is empty", () => {
    expect(isAllowedOrigin("https://huddle.app", "")).toBe(false);
  });
});
