/**
 * End-to-end encryption for live sessions (AES-GCM, 256-bit key).
 * The key travels only in the invite link's #fragment (never sent to the server),
 * so the relay only ever sees ciphertext.
 */

/** Turns a message payload into what goes over the connection and back. The type byte is never encoded. */
export interface Codec {
  encode(plain: Uint8Array): Promise<Uint8Array<ArrayBuffer>>;
  /** Rejects when the data wasn't made with the same key (or was tampered with). */
  decode(data: Uint8Array): Promise<Uint8Array>;
}

// AES-GCM's standard nonce size: fresh random one per message
const IV_BYTES = 12;

// GCM's authentication tag, appended to the ciphertext
const TAG_BYTES = 16;

// 32 bytes as base64url without padding
const KEY_TEXT = /^[A-Za-z0-9_-]{43}$/;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** A new random key for a new session, plus its text form for the invite link. */
export async function generateSessionKey(): Promise<{ key: CryptoKey; text: string }> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);

  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  return { key, text: toBase64Url(raw) };
}

/** Reads a key from its link form.
 * Rejects anything that isn't exactly a 256-bit key. */
export async function importSessionKey(text: string): Promise<CryptoKey> {
  if (!isSessionKeyText(text)) {
    throw new Error("not a session key");
  }

  return crypto.subtle.importKey("raw", fromBase64Url(text), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export function isSessionKeyText(text: string): boolean {
  return KEY_TEXT.test(text);
}

/**
 * The relay room for a session, derived from its key. 43 characters, matching the relay's [A-Za-z0-9_-] rule.
 * Prevents old links from reaching new session
 */
export async function roomIdForKey(keyText: string): Promise<string> {
  // the prefix keeps this hash from ever matching a hash of the key made for another purpose
  const input = new TextEncoder().encode(`huddle-room:v1:${keyText}`);
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", input)));
}

/** Message payload format: [12-byte IV][ciphertext + 16-byte tag]. */
export function aesCodec(key: CryptoKey): Codec {
  return {
    async encode(plain) {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));

      const sealed = new Uint8Array(
        await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain.slice()),
      );

      const out = new Uint8Array(IV_BYTES + sealed.length);
      out.set(iv);
      out.set(sealed, IV_BYTES);
      return out;
    },

    async decode(data) {
      if (data.length < IV_BYTES + TAG_BYTES) {
        throw new Error("message too short");
      }

      const iv = data.slice(0, IV_BYTES);
      const sealed = data.slice(IV_BYTES);
      return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, sealed));
    },
  };
}

/** No encryption: used by tests and by anything that doesn't pass a codec. */
export const plainCodec: Codec = {
  encode: async (plain) => plain.slice(),
  decode: async (data) => data,
};
