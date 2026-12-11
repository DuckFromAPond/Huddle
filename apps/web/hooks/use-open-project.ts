"use client";

import { useEffect, useState } from "react";
import { deleteProject, openProject, type OpenProject } from "@/lib/storage/projects";
import { requestPersistentStorage } from "@/lib/storage/persist";
import { roomUrl } from "@/lib/sync/config";
import { aesCodec, importSessionKey, roomIdForKey, compressed } from "@/lib/sync/crypto";
import { createSyncProvider, type SyncProvider } from "@/lib/sync/provider";
import {
  forgetShareKey,
  isSessionActive,
  leaveSession,
  readHashKey,
  sessionKeyFor,
} from "@/lib/sync/session";

export type OpenProjectState =
  | { status: "loading" }
  | { status: "joining" } // from invite link, so no local copy: currently syncing from the room
  | { status: "not-found" }
  | { status: "session-not-found" } // from invite link, but nobody is sharing right now (or the link was reset)
  | { status: "unreachable" } // from invite link, but the relay didn't answer in time
  | { status: "error" }
  | { status: "ready"; project: OpenProject; joinSession: boolean };

const LOADING: OpenProjectState = { status: "loading" };
const JOIN_TIMEOUT_MS = 15_000;

/**
 * The ONLY place that opens a project for the UI.
 * Waits for IndexedDB, then reports:
 * - loading -> ready | not-found | error.
 *
 * An invite link (#key) for a project not on this device goes through:
 * - joining -> ready | session-not-found | unreachable.
 *
 * Always closes the project when the id changes or the component unmounts.
 */
export function useOpenProject(id: string): OpenProjectState {
  // the result remembers which id it belongs to, so a new id reads as "loading"
  // without calling setState synchronously inside the effect
  const [result, setResult] = useState<{ id: string; state: OpenProjectState } | null>(null);

  useEffect(() => {
    let cancelled = false; // strict mode runs effects twice; the first run must not win
    let project: OpenProject | undefined;
    let joiner: SyncProvider | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const joinNow = isSessionActive(id); // invite link, or a refresh while sharing
    const linkKey = readHashKey();

    if (linkKey) {
      sessionKeyFor(id); // save the invite link's key with this project
    }

    const show = (state: OpenProjectState) => {
      if (!cancelled) {
        setResult({ id, state });
      }
    };

    const ready = (opened: OpenProject, joinSession: boolean) => {
      project = opened;
      show({ status: "ready", project: opened, joinSession });
      // req persistent storage for new joiners who never create or import a project
      void requestPersistentStorage();
    };

    // close and remove the empty database openProject just created
    const discard = async (opened: OpenProject) => {
      project = undefined;
      await opened.close();
      await deleteProject(id);
    };

    const failJoin = async (opened: OpenProject, state: OpenProjectState) => {
      clearTimeout(timer);
      joiner?.destroy();
      joiner = undefined;
      leaveSession(id); // don't retry on refresh
      forgetShareKey(id); // the project isn't on this device, so don't keep a key for it
      await discard(opened);
      show(state);
    };

    openProject(id)
      .then(async (opened) => {
        if (cancelled) {
          await opened.close();
          return;
        }

        if (opened.existedLocally) {
          // with a local copy, an invite link just means "connect" (the board starts the session)
          ready(opened, joinNow);
          return;
        }

        if (linkKey === null) {
          await discard(opened);
          show({ status: "not-found" });
          return;
        }

        // a joiner with no local copy starts EMPTY and syncs from the room.
        project = opened; // so cleanup closes it if the user leaves mid-join
        show({ status: "joining" });

        let key: CryptoKey;
        let roomId: string;
        try {
          key = await importSessionKey(linkKey);
          roomId = await roomIdForKey(linkKey);
        } catch {
          await failJoin(opened, { status: "session-not-found" });
          return;
        }
        if (cancelled) return;

        timer = setTimeout(() => {
          void failJoin(opened, { status: "unreachable" });
        }, JOIN_TIMEOUT_MS);

        joiner = createSyncProvider(opened.doc, {
          url: roomUrl(roomId),
          codec: compressed(aesCodec(key)),
          onSynced: (roomWasEmpty) => {
            if (roomWasEmpty) {
              // nothing we could decrypt: nobody's sharing right now, or the link was reset
              void failJoin(opened, { status: "session-not-found" });
              return;
            }
            // this temporary connection only fetched the project; the board's session takes over
            clearTimeout(timer);
            joiner?.destroy();
            joiner = undefined;
            ready(opened, true);
          },
        });
      })
      .catch(() => {
        // e.g. IndexedDB blocked (some private-browsing modes)
        show({ status: "error" });
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      joiner?.destroy();
      void project?.close();
    };
  }, [id]);

  return result?.id === id ? result.state : LOADING;
}
