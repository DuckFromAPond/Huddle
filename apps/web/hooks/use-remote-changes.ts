"use client";

import { useEffect, useRef, useState } from "react";
import type * as Y from "yjs";
import { onRemoteCardChanges, type RemoteChange } from "@/lib/doc/remote-changes";

const SHOW_MS = 2000;
// joining or reconnecting delivers many cards at once: highlighting all of them says nothing
const MAX_BATCH = 5;

const NONE: ReadonlyMap<string, RemoteChange> = new Map();

/**
 * Cards someone else just changed, each for about 2 seconds.
 * `paused`: ignore changes (e.g. during your own drag).
 * `ignoreId`: a card never to highlight (the open one).
 */
export function useRemoteChanges(
  doc: Y.Doc,
  { paused = false, ignoreId }: { paused?: boolean; ignoreId?: string | null } = {},
): ReadonlyMap<string, RemoteChange> {
  const [shown, setShown] = useState(NONE);

  // read the latest options from the subscription without resubscribing on every render
  const options = useRef({ paused, ignoreId });
  useEffect(() => {
    options.current = { paused, ignoreId };
  });

  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    const hide = (id: string) => {
      timers.delete(id);
      setShown((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    };

    const stop = onRemoteCardChanges(doc, (changes) => {
      const { paused, ignoreId } = options.current;
      if (paused || changes.size > MAX_BATCH) return;

      const fresh = [...changes].filter(([id]) => id !== ignoreId);
      if (fresh.length === 0) return;

      setShown((prev) => new Map([...prev, ...fresh]));
      for (const [id] of fresh) {
        clearTimeout(timers.get(id)); // changed again: keep it lit for the full time
        timers.set(
          id,
          setTimeout(() => hide(id), SHOW_MS),
        );
      }
    });

    return () => {
      stop();
      timers.forEach(clearTimeout);
    };
  }, [doc]);

  return shown;
}
