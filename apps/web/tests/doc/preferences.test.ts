import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, parsePreferences, type Preferences } from "@/lib/preferences";

describe("parsePreferences", () => {
  it("returns the defaults when nothing is saved", () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences("")).toEqual(DEFAULT_PREFERENCES);
  });

  it("parses every preference (catches a new key missing from the parser)", () => {
    // flip every default, so a key the parser forgets comes back as the default and fails
    const flipped: Preferences = { ...DEFAULT_PREFERENCES };
    for (const key of Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[]) {
      flipped[key] = !DEFAULT_PREFERENCES[key];
    }
    expect(parsePreferences(JSON.stringify(flipped))).toEqual(flipped);
  });

  it("uses the default for each key that's missing", () => {
    // saved before cardTilt existed
    const saved = JSON.stringify({ dotBackground: true, compactCards: false });
    expect(parsePreferences(saved)).toEqual({ ...DEFAULT_PREFERENCES, dotBackground: true });
  });

  it("uses the default for a value with the wrong type, and keeps the valid ones", () => {
    const saved = JSON.stringify({ dotBackground: "yes", compactCards: 1, cardTilt: false });
    expect(parsePreferences(saved)).toEqual({
      ...DEFAULT_PREFERENCES,
      cardTilt: false,
    });
  });

  it("drops keys it doesn't know", () => {
    const saved = JSON.stringify({ ...DEFAULT_PREFERENCES, removedSetting: true });
    expect(parsePreferences(saved)).not.toHaveProperty("removedSetting");
  });

  it.each(["not json", "{", "null", "42", "[]", '"text"'])(
    "falls back to the defaults for %s",
    (raw) => {
      expect(parsePreferences(raw)).toEqual(DEFAULT_PREFERENCES);
    },
  );
});
