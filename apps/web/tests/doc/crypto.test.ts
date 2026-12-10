import { describe, expect, it } from "vitest";
import {
  aesCodec,
  generateSessionKey,
  importSessionKey,
  isSessionKeyText,
  roomIdForKey,
} from "@/lib/sync/crypto";

const bytes = (...b: number[]) => new Uint8Array(b);

describe("session keys", () => {
  it("generates a 43-character link-safe key", async () => {
    const { text } = await generateSessionKey();
    expect(text).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("generates a different key every time", async () => {
    const a = await generateSessionKey();
    const b = await generateSessionKey();
    expect(a.text).not.toBe(b.text);
  });

  it("round-trips: a key imported from its text decrypts what the original encrypted", async () => {
    const { key, text } = await generateSessionKey();
    const sealed = await aesCodec(key).encode(bytes(1, 2, 3));
    const imported = await importSessionKey(text);
    expect([...(await aesCodec(imported).decode(sealed))]).toEqual([1, 2, 3]);
  });

  it("rejects text that isn't a key", async () => {
    expect(isSessionKeyText("join")).toBe(false);
    expect(isSessionKeyText("a".repeat(42))).toBe(false);
    expect(isSessionKeyText("a".repeat(43) + "=")).toBe(false);
    await expect(importSessionKey("not-a-key")).rejects.toThrow();
  });
});

describe("aesCodec", () => {
  it("decodes what it encoded", async () => {
    const { key } = await generateSessionKey();
    const codec = aesCodec(key);
    const plain = bytes(0, 0, 255, 7, 0);
    expect([...(await codec.decode(await codec.encode(plain)))]).toEqual([...plain]);
  });

  it("never sends the plaintext: the output doesn't contain the input", async () => {
    const { key } = await generateSessionKey();
    const plain = new TextEncoder().encode("Secret card title");
    const sealed = await aesCodec(key).encode(plain);
    expect(new TextDecoder().decode(sealed)).not.toContain("Secret");
  });

  it("uses a fresh IV, so the same message encrypts differently each time", async () => {
    const { key } = await generateSessionKey();
    const codec = aesCodec(key);
    const a = await codec.encode(bytes(1, 2, 3));
    const b = await codec.encode(bytes(1, 2, 3));
    expect([...a]).not.toEqual([...b]);
  });

  it("can't be read with a different key", async () => {
    const mine = await generateSessionKey();
    const theirs = await generateSessionKey();
    const sealed = await aesCodec(mine.key).encode(bytes(1, 2, 3));
    await expect(aesCodec(theirs.key).decode(sealed)).rejects.toThrow();
  });

  it("detects tampering", async () => {
    const { key } = await generateSessionKey();
    const codec = aesCodec(key);
    const sealed = await codec.encode(bytes(1, 2, 3));
    sealed[sealed.length - 1] ^= 1;
    await expect(codec.decode(sealed)).rejects.toThrow();
  });

  it("rejects messages too short to be real", async () => {
    const { key } = await generateSessionKey();
    await expect(aesCodec(key).decode(bytes(1, 2, 3))).rejects.toThrow();
  });
});

describe("roomIdForKey", () => {
  it("gives the same room for the same key (everyone with the link meets there)", async () => {
    const { text } = await generateSessionKey();
    expect(await roomIdForKey(text)).toBe(await roomIdForKey(text));
  });

  it("gives a different room for a new key (old links lead nowhere)", async () => {
    const a = await generateSessionKey();
    const b = await generateSessionKey();
    expect(await roomIdForKey(a.text)).not.toBe(await roomIdForKey(b.text));
  });

  it("fits the relay's room id rule and doesn't reveal the key", async () => {
    const { text } = await generateSessionKey();
    const room = await roomIdForKey(text);
    expect(room).toMatch(/^[\w-]{1,64}$/);
    expect(room).not.toContain(text.slice(0, 10));
  });
});
