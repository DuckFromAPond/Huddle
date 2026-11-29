import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PREFERENCES,
  getPreferencesSnapshot,
  parsePreferences,
  setPreference,
  subscribePreferences,
} from "@/lib/preferences";

const KEY = "huddle:preferences";
const current = () => parsePreferences(getPreferencesSnapshot());

beforeEach(() => {
  localStorage.clear();
});

describe("setPreference", () => {
  it("saves the value", () => {
    setPreference("cardTilt", false);
    expect(current().cardTilt).toBe(false);
  });

  it("keeps the other preferences", () => {
    setPreference("dotBackground", true);
    setPreference("cardTilt", false);
    expect(current()).toEqual({ ...DEFAULT_PREFERENCES, dotBackground: true, cardTilt: false });
  });

  it("replaces a corrupted saved value with valid JSON", () => {
    localStorage.setItem(KEY, "{broken");
    setPreference("compactCards", true);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      ...DEFAULT_PREFERENCES,
      compactCards: true,
    });
  });
});

describe("subscribePreferences", () => {
  it("notifies after a change in this tab", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribePreferences(onChange);

    setPreference("cardTilt", false);
    expect(onChange).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it("notifies after a change in another tab", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribePreferences(onChange);

    // the browser fires this in every OTHER tab when localStorage changes
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    expect(onChange).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it("stops notifying after unsubscribe", () => {
    const onChange = vi.fn();
    subscribePreferences(onChange)();

    setPreference("cardTilt", false);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
