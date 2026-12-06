import { describe, expect, it } from "vitest";
import type { Storage } from "@/src/core/types";

const bytes = (...b: number[]) => new Uint8Array(b);

/** Runs `test` with a fresh, empty Storage. Lets each implementation set up however it needs (sync or async). */
export type WithStorage = (test: (s: Storage) => void) => void | Promise<void>;

/** Every Storage implementation must pass these. Each test gets a fresh, empty storage from `withStorage`. */
// generic test to run for every implementation in the storage.test files (not in this file)
export function describeStorage(name: string, withStorage: WithStorage) {
  describe(`Storage contract: ${name}`, () => {
    it("starts empty", () =>
      withStorage((s) => {
        expect(s.readAll()).toEqual([]);
        expect(s.count()).toBe(0);
      }));

    it("returns appended updates in arrival order", () =>
      withStorage((s) => {
        s.append(bytes(0, 1));
        s.append(bytes(0, 2));
        expect(s.readAll()).toEqual([bytes(0, 1), bytes(0, 2)]);
        expect(s.count()).toBe(2);
      }));

    it("keeps bytes exactly, including zeros", () =>
      withStorage((s) => {
        const tricky = bytes(0, 0, 255, 0, 10);
        s.append(tricky);
        expect(s.readAll()).toEqual([tricky]);
      }));

    it("replaces the first `upTo` updates with a snapshot and keeps later ones", () =>
      withStorage((s) => {
        s.append(bytes(0, 1));
        s.append(bytes(0, 2));
        s.append(bytes(0, 3));
        s.replaceWithSnapshot(bytes(2, 9), 2);
        expect(s.readAll()).toEqual([bytes(2, 9), bytes(0, 3)]);
        expect(s.count()).toBe(1); // count = updates since the snapshot
      }));

    it("a newer snapshot replaces the older one", () =>
      withStorage((s) => {
        s.append(bytes(0, 1));
        s.replaceWithSnapshot(bytes(2, 8), 1);
        s.append(bytes(0, 2));
        s.replaceWithSnapshot(bytes(2, 9), 1);
        expect(s.readAll()).toEqual([bytes(2, 9)]);
      }));

    it("deleteAll removes everything", () =>
      withStorage((s) => {
        s.append(bytes(0, 1));
        s.replaceWithSnapshot(bytes(2, 9), 1);
        s.append(bytes(0, 2));
        s.deleteAll();
        expect(s.readAll()).toEqual([]);
        expect(s.count()).toBe(0);
      }));
  });
}
