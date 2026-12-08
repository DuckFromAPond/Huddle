import { describe, expect, it } from "vitest";
import { MessageType, frame, readType } from "@/lib/sync/protocol";

describe("frame", () => {
  it("puts the type byte first, then the payload", () => {
    expect([...frame(MessageType.Update, new Uint8Array([7, 8, 9]))]).toEqual([0, 7, 8, 9]);
  });

  it("makes a one-byte message when there is no payload", () => {
    expect([...frame(MessageType.SyncDone)]).toEqual([3]);
  });

  it("copies the payload instead of sharing its memory", () => {
    const payload = new Uint8Array([1, 2]);
    const msg = frame(MessageType.Update, payload);
    payload[0] = 99;
    expect([...msg]).toEqual([0, 1, 2]);
  });

  it("frames a payload that is a view into a larger buffer", () => {
    const big = new Uint8Array([5, 6, 7, 8]);
    expect([...frame(MessageType.Snapshot, big.subarray(1, 3))]).toEqual([2, 6, 7]);
  });
});

describe("readType", () => {
  it("reads every known type", () => {
    for (const t of Object.values(MessageType)) {
      expect(readType(new Uint8Array([t]))).toBe(t);
    }
  });

  it("returns null for an empty message", () => {
    expect(readType(new Uint8Array())).toBeNull();
  });

  it("returns null for an unknown type", () => {
    expect(readType(new Uint8Array([99, 1, 2]))).toBeNull();
  });

  it("round-trips with frame", () => {
    expect(readType(frame(MessageType.SnapshotRequest))).toBe(MessageType.SnapshotRequest);
  });
});
