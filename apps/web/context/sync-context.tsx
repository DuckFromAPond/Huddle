// The live session for an OPEN project: start/stop sharing and the connection status

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useProject } from "@/context/proj-context";
import { roomUrl, setJoinHash } from "@/lib/sync/config";
import { createSyncProvider, type SyncProvider, type SyncStatus } from "@/lib/sync/provider";

interface SyncSession {
  /** null = not sharing */
  status: SyncStatus | null;
  /** false when the browser has no network; lets the UI say "Offline" instead of "Reconnecting…" */
  online: boolean;
  start(): void;
  /** leave the session but Local data stays. */
  stop(): void;
}

const SyncContext = createContext<SyncSession | null>(null);

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** `autoStart`: set to true for page opened from an invite link to join the session right away. False by default (won't start session from opening project) */
export function SyncSessionProvider({
  children,
  autoStart = false,
}: {
  children: ReactNode;
  autoStart?: boolean;
}) {
  const { id, doc } = useProject();
  const providerRef = useRef<SyncProvider | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);

  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  const stop = useCallback(() => {
    if (providerRef.current) {
      providerRef.current.destroy();
      providerRef.current = null;
      setJoinHash(false); // a refresh after leaving shouldn't rejoin
    }
    setStatus(null);
  }, []);

  const start = useCallback(() => {
    if (providerRef.current) return;

    providerRef.current = createSyncProvider(doc, { url: roomUrl(id), onStatus: setStatus });
    setJoinHash(true); // a refresh while sharing rejoins
  }, [doc, id]);

  useEffect(() => {
    if (autoStart) {
      start();
    }
  }, [autoStart, start]);

  // leaving the page (or switching project) ends the session
  useEffect(() => stop, [doc, stop]);

  return (
    <SyncContext.Provider value={{ status, online, start, stop }}>{children}</SyncContext.Provider>
  );
}

export function useSyncSession(): SyncSession {
  const session = useContext(SyncContext);
  if (!session) {
    throw new Error("useSyncSession must be used inside SyncSessionProvider");
  }

  return session;
}
