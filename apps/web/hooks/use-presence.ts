"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { Awareness } from "y-protocols/awareness";
import { useSyncSession } from "@/context/sync-context";
import { listPeople, type Person } from "@/lib/sync/presence";

const NOBODY: Person[] = [];
const noSubscribe = () => () => {};
const getNobody = () => NOBODY;

/** A store over awareness with a stable snapshot (useSyncExternalStore needs the same array until something changes). */
function peopleStore(awareness: Awareness) {
  let people = listPeople(awareness.getStates(), awareness.clientID);
  return {
    subscribe(onChange: () => void) {
      const handler = () => {
        people = listPeople(awareness.getStates(), awareness.clientID);
        onChange();
      };
      awareness.on("change", handler);
      return () => awareness.off("change", handler);
    },
    get: () => people,
  };
}

/** Everyone in the live session, you first. Empty when not sharing. */
export function usePresence(): Person[] {
  const { awareness } = useSyncSession();
  const store = useMemo(() => (awareness ? peopleStore(awareness) : null), [awareness]);
  return useSyncExternalStore(store?.subscribe ?? noSubscribe, store?.get ?? getNobody, getNobody);
}
