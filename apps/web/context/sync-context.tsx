// The live session for the OPEN project: start/stop sharing and the connection status

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useProject } from "@/context/proj-context";
import { roomUrl } from "@/lib/sync/config";
import { createSyncProvider, type SyncProvider, type SyncStatus } from "@/lib/sync/provider";

interface SyncSession {
  /** null = not sharing */
  status: SyncStatus | null;
  start(): void;
  /** Leave the session. Local data stays. */
  stop(): void;
}

const SyncContext = createContext<SyncSession | null>(null);

export function SyncSessionProvider({ children }: { children: ReactNode }) {
  const { id, doc } = useProject();
  const providerRef = useRef<SyncProvider | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);

  const stop = useCallback(() => {
    providerRef.current?.destroy();
    providerRef.current = null;
    setStatus(null);
  }, []);

  const start = useCallback(() => {
    if (providerRef.current) return;
    providerRef.current = createSyncProvider(doc, { url: roomUrl(id), onStatus: setStatus });
  }, [doc, id]);

  // leaving the page (or switching project) ends the session
  useEffect(() => stop, [doc, stop]);

  return <SyncContext.Provider value={{ status, start, stop }}>{children}</SyncContext.Provider>;
}

export function useSyncSession(): SyncSession {
  const session = useContext(SyncContext);
  if (!session) throw new Error("useSyncSession must be used inside SyncSessionProvider");
  return session;
}
