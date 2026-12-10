import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enterSession,
  forgetShareKey,
  inviteUrl,
  isSessionActive,
  leaveSession,
  readHashKey,
  sessionKeyFor,
} from "@/lib/sync/session";

const KEY = "a".repeat(43);
const OTHER = "b".repeat(43);

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

/** Minimal browser: location (with hash), history.replaceState, localStorage, sessionStorage. */
function fakeBrowser(hash = "", local = memoryStorage()) {
  const location = {
    origin: "http://app.localhost:3000",
    pathname: "/projects/p1",
    search: "",
    hash,
  };
  vi.stubGlobal("window", {
    location,
    history: {
      state: null,
      replaceState: (_s: unknown, _t: string, url: string) => {
        const i = url.indexOf("#");
        location.hash = i === -1 ? "" : url.slice(i);
      },
    },
    localStorage: local,
    sessionStorage: memoryStorage(), // per tab: a new fakeBrowser() is a new tab
  });
  return { location, local };
}

describe("share link keys", () => {
  beforeEach(() => fakeBrowser());
  afterEach(() => vi.unstubAllGlobals());

  it("reads a key from the #fragment, and ignores a #fragment that isn't a key", () => {
    fakeBrowser(`#${KEY}`);
    expect(readHashKey()).toBe(KEY);
    fakeBrowser("#join");
    expect(readHashKey()).toBeNull();
  });

  it("keeps the same link across sessions: the key survives Stop and a new tab", () => {
    const { local } = fakeBrowser();
    enterSession("p1", KEY);
    leaveSession("p1");
    fakeBrowser("", local); // new tab, same device
    expect(sessionKeyFor("p1")).toBe(KEY);
  });

  it("a joiner saves the invite link's key, so they can start the same session later", () => {
    const { local } = fakeBrowser(`#${KEY}`);
    sessionKeyFor("p1");
    fakeBrowser("", local);
    expect(sessionKeyFor("p1")).toBe(KEY);
  });

  it("an invite link with a newer key replaces the saved one", () => {
    const { local } = fakeBrowser();
    enterSession("p1", KEY);
    fakeBrowser(`#${OTHER}`, local);
    expect(sessionKeyFor("p1")).toBe(OTHER);
  });

  it("keeps keys per project", () => {
    const { local } = fakeBrowser();
    enterSession("p1", KEY);
    fakeBrowser("", local); // another page, same device
    expect(sessionKeyFor("p2")).toBeNull();
  });

  it("joins right away only from an invite link or a refresh while sharing", () => {
    const { location, local } = fakeBrowser();
    expect(isSessionActive("p1")).toBe(false);

    enterSession("p1", KEY);
    expect(location.hash).toBe(`#${KEY}`);
    location.hash = ""; // opening a card dropped the #fragment
    expect(isSessionActive("p1")).toBe(true); // a refresh still rejoins

    leaveSession("p1");
    expect(isSessionActive("p1")).toBe(false);

    fakeBrowser("", local); // a saved key alone doesn't auto-join
    expect(isSessionActive("p1")).toBe(false);
    fakeBrowser(`#${KEY}`, local);
    expect(isSessionActive("p1")).toBe(true);
  });

  it("leave clears a key #fragment but leaves other #fragments alone", () => {
    const { location } = fakeBrowser(`#${KEY}`);
    leaveSession("p1");
    expect(location.hash).toBe("");
    fakeBrowser("#section");
    leaveSession("p1");
    expect(window.location.hash).toBe("#section");
  });

  it("reset link forgets the saved key", () => {
    enterSession("p1", KEY);
    leaveSession("p1");
    forgetShareKey("p1");
    expect(sessionKeyFor("p1")).toBeNull();
  });

  it("builds the invite link with the key after #", () => {
    expect(inviteUrl("p1", KEY)).toBe(`http://app.localhost:3000/projects/p1#${KEY}`);
  });
});
