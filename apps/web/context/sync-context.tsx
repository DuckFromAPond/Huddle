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
import { roomUrl } from "@/lib/sync/config";
import {
  aesCodec,
  generateSessionKey,
  importSessionKey,
  roomIdForKey,
  compressed,
} from "@/lib/sync/crypto";
import { createSyncProvider, type SyncProvider, type SyncStatus } from "@/lib/sync/provider";
import {
  enterSession,
  forgetShareKey,
  inviteUrl,
  leaveSession,
  sessionKeyFor,
} from "@/lib/sync/session";
import { useIdentity } from "@/hooks/use-identity";
import { getIdentity } from "@/lib/identity";
import { Awareness } from "y-protocols/awareness";
import type { PresenceState } from "@/lib/sync/presence";
import type { Author } from "@/lib/schema";

interface SyncSession {
  /** null = not sharing */
  status: SyncStatus | null;
  /** false when the browser has no network; lets the UI say "Offline" instead of "Reconnecting…" */
  online: boolean;
  /** The invite link (with the key after #), once the session has a key. */
  link: string | null;
  start(): void;
  /** Leave the session. Local data stays, and so does the link (it works again next time). */
  stop(): void;
  /** Replace the link: every old link stops working. Restarts the session if one is running. */
  resetLink(): void;
  /** Presence for the session; null when not sharing. */
  awareness: Awareness | null;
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

/** `autoStart`: the project was opened from an invite link (or refreshed while sharing), so join right away. */
export function SyncSessionProvider({
  children,
  autoStart = false,
}: {
  children: ReactNode;
  autoStart?: boolean;
}) {
  const { id, doc } = useProject();
  const providerRef = useRef<SyncProvider | null>(null);
  // set while the key is being made (async); lets stop() cancel a start that hasn't finished
  const startingRef = useRef<object | null>(null);

  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const [awareness, setAwareness] = useState<Awareness | null>(null);
  const awarenessRef = useRef<Awareness | null>(null);
  const identity = useIdentity();

  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  // Disconnects but keeps the key: used on unmount,
  // so strict mode's remount (or coming back to the project in this tab) rejoins the same session instead of starting a new one.
  const disconnect = useCallback(() => {
    startingRef.current = null;
    providerRef.current?.destroy();
    providerRef.current = null;

    awarenessRef.current?.destroy();
    awarenessRef.current = null;

    setAwareness(null);
    setStatus(null);
    setLink(null);
  }, []);

  const stop = useCallback(() => {
    disconnect();
    leaveSession(id); // a refresh after leaving shouldn't rejoin
  }, [disconnect, id]);

  const start = useCallback(() => {
    if (providerRef.current || startingRef.current) return;
    const attempt = {};
    startingRef.current = attempt;
    setStatus("connecting");

    void (async () => {
      try {
        // the project's saved link key (same link every time), or a fresh one for its first share
        const existing = sessionKeyFor(id);
        const { key, text } = existing
          ? { key: await importSessionKey(existing), text: existing }
          : await generateSessionKey();
        const roomId = await roomIdForKey(text);

        if (startingRef.current !== attempt) return; // stopped or unmounted while the key was made
        startingRef.current = null;

        enterSession(id, text);
        setLink(inviteUrl(id, text));

        const presence = new Awareness(doc);
        presence.setLocalState(presenceStateFor(getIdentity()));
        awarenessRef.current = presence;
        setAwareness(presence);

        providerRef.current = createSyncProvider(doc, {
          url: roomUrl(roomId),
          codec: compressed(aesCodec(key)),
          awareness: presence,
          onStatus: setStatus,
        });
      } catch {
        // WebCrypto unavailable (needs HTTPS or localhost) or a corrupt saved key: back to not sharing
        if (startingRef.current === attempt) {
          startingRef.current = null;
          leaveSession(id);
          forgetShareKey(id);
          setStatus(null);
        }
      }
    })();
  }, [doc, id]);

  const resetLink = useCallback(() => {
    const wasSharing = providerRef.current !== null || startingRef.current !== null;
    disconnect();
    leaveSession(id); // clear the old key from the address bar so start() can't pick it up
    forgetShareKey(id);
    if (wasSharing) {
      start(); // a new key means a new room; send people the new link
    }
  }, [disconnect, id, start]);

  useEffect(() => {
    if (autoStart) {
      start();
    }
  }, [autoStart, start]);

  // renaming yourself (or changing color) mid-session updates everyone's view right away
  useEffect(() => {
    if (!awareness || !identity) return; // identity is null only on the very first paint
    awareness.setLocalStateField("user", presenceStateFor(identity).user);
  }, [awareness, identity]);

  // leaving the page (or switching project) disconnects
  useEffect(() => disconnect, [doc, disconnect]);

  return (
    <SyncContext.Provider value={{ status, online, link, awareness, start, stop, resetLink }}>
      {children}
    </SyncContext.Provider>
  );
}

/** What this client shares as its presence. */
function presenceStateFor(identity: Author): PresenceState {
  return { user: { id: identity.id, name: identity.name, color: identity.color }, card: null };
}

export function useSyncSession(): SyncSession {
  const session = useContext(SyncContext);
  if (!session) {
    throw new Error("useSyncSession must be used inside SyncSessionProvider");
  }

  return session;
}
