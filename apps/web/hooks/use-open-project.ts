"use client";

import { useEffect, useState } from "react";
import { deleteProject, openProject, type OpenProject } from "@/lib/storage/projects";
import { requestPersistentStorage } from "@/lib/storage/persist";
import { isJoinLink, roomUrl } from "@/lib/sync/config";
import { createSyncProvider, type SyncProvider } from "@/lib/sync/provider";

export type OpenProjectState =
  | { status: "loading" }
  | { status: "joining" } // invite link, no local copy: syncing from the room
  | { status: "not-found" }
  | { status: "session-not-found" } // invite link, but the room is empty (ended or never existed)
  | { status: "unreachable" } // invite link, but the relay didn't answer in time
  | { status: "error" }
  | { status: "ready"; project: OpenProject; joinSession: boolean };

const LOADING: OpenProjectState = { status: "loading" };
const JOIN_TIMEOUT_MS = 15_000;

/**
 * Opens a project for the UI.
 * Waits for IndexedDB, then reports loading -> ready | not-found | error.
 * Invite links (#join)  go through joining -> ready | session-not-found | unreachable.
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
    const join = isJoinLink();

    const show = (state: OpenProjectState) => {
      if (!cancelled) setResult({ id, state });
    };

    const ready = (opened: OpenProject, joinSession: boolean) => {
      project = opened;
      show({ status: "ready", project: opened, joinSession });
      // request persistent storage for new joiners too, who never create or import a project
      void requestPersistentStorage();
    };

    // close and remove the empty database openProject just created
    const discard = async (opened: OpenProject) => {
      project = undefined;
      await opened.close();
      await deleteProject(id);
    };

    openProject(id)
      .then(async (opened) => {
        if (cancelled) {
          await opened.close();
          return;
        }

        if (opened.existedLocally) {
          ready(opened, join); // with a local copy, an invite link just connects (the board starts the session)
          return;
        }

        if (!join) {
          await discard(opened);
          show({ status: "not-found" });
          return;
        }

        // Rule 1: a joiner with no local copy starts EMPTY and syncs from the room.
        project = opened; // so cleanup closes it if the user leaves mid-join
        show({ status: "joining" });

        const stopJoining = () => {
          clearTimeout(timer);
          joiner?.destroy();
          joiner = undefined;
        };

        timer = setTimeout(() => {
          stopJoining();
          void discard(opened).then(() => show({ status: "unreachable" }));
        }, JOIN_TIMEOUT_MS);

        joiner = createSyncProvider(opened.doc, {
          url: roomUrl(id),
          onSynced: (roomWasEmpty) => {
            // this temporary connection only fetches the project; the board's session takes over after
            stopJoining();
            if (roomWasEmpty) {
              void discard(opened).then(() => show({ status: "session-not-found" }));
              return;
            }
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
