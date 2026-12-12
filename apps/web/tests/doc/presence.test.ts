import { describe, expect, it } from "vitest";
import { listPeople, readUser } from "@/lib/sync/presence";
import { IDENTITY_COLORS } from "@/lib/identity";

const user = (id: string, name: string, color = "#007190") => ({
  user: { id, name, color },
  card: null,
});

describe("readUser", () => {
  it("accepts a well-formed user", () => {
    expect(readUser(user("riley", "Riley"))).toEqual({
      id: "riley",
      name: "Riley",
      color: "#007190",
    });
  });

  it("rejects anything that isn't a user (peers are untrusted)", () => {
    for (const bad of [
      null,
      42,
      "x",
      {},
      { user: null },
      { user: { name: "No id" } },
      { user: { id: 5, name: "x" } },
    ]) {
      expect(readUser(bad)).toBeNull();
    }
  });

  it("trims and caps names, and falls back for empty ones", () => {
    expect(readUser(user("riley", "  " + "x".repeat(100)))!.name).toHaveLength(40);
    expect(readUser(user("riley", "   "))!.name).toBe("Someone");
  });

  it("keeps every color from the identity palette", () => {
    for (const { hex } of IDENTITY_COLORS) {
      expect(readUser(user("riley", "Riley", hex))!.color).toBe(hex);
    }
  });

  it("replaces a color that isn't a plain hex value (no CSS injection)", () => {
    expect(readUser(user("riley", "Riley", "red; background: url(x)"))!.color).toBe("#547076");
  });
});

describe("listPeople", () => {
  it("lists you first, then others by name", () => {
    const states = new Map<number, unknown>([
      [1, user("riley", "Riley")],
      [2, user("morgan", "Morgan")],
      [3, user("casey", "Casey")],
    ]);
    expect(listPeople(states, 1).map((p) => [p.name, p.isYou])).toEqual([
      ["Riley", true],
      ["Casey", false],
      ["Morgan", false],
    ]);
  });

  it("counts the same identity in two tabs once", () => {
    const states = new Map<number, unknown>([
      [1, user("riley", "Riley")],
      [2, user("riley", "Riley")], // my other tab
      [3, user("morgan", "Morgan")],
      [4, user("morgan", "Morgan")],
    ]);
    expect(listPeople(states, 1)).toHaveLength(2);
  });

  it("skips malformed peers instead of crashing", () => {
    const states = new Map<number, unknown>([
      [1, user("riley", "Riley")],
      [2, { garbage: true }],
    ]);
    expect(listPeople(states, 1)).toHaveLength(1);
  });
});
