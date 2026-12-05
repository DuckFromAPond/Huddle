"use client";

import { useCallback, useSyncExternalStore } from "react";
import { getColumns, type Column } from "@/lib/doc/columns";
import * as Y from "yjs";

/**
 * Re-renders when the doc's "columns" map changes, from this user or a peer.
 * getColumns must return the same array until that map changes, or this loops.
 */
export function useColumns(doc: Y.Doc): Column[] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const map = doc.getMap("columns");
      map.observeDeep(onChange);
      return () => map.unobserveDeep(onChange);
    },
    [doc],
  );
  const snapshot = () => getColumns(doc);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
