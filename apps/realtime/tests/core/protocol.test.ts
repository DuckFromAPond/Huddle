import { describe, expect, it } from "vitest";
import { MessageType, readType } from "@/src/core/protocol";

describe("readType", () => {
  it("reads every known message type from the first byte", () => {
    for (const type of Object.values(MessageType)) {
      expect(readType(new Uint8Array([type]))).toBe(type);
    }
  });

  it("only looks at the first byte, not the payload", () => {
    const update = new Uint8Array([MessageType.Update, 9, 9, 9]);
    expect(readType(update)).toBe(MessageType.Update);
  });

  it("returns null for an empty message", () => {
    expect(readType(new Uint8Array())).toBeNull();
  });

  it("returns null for an unknown type byte", () => {
    expect(readType(new Uint8Array([5]))).toBeNull();
    expect(readType(new Uint8Array([255]))).toBeNull();
  });
});
