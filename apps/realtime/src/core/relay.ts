import type { Broadcaster, Connection, Limits, Storage } from "@/src/core/types";
import { readType, MessageType } from "@/src/core/protocol";

export interface RelayDeps {
  storage: Storage;
  broadcast: Broadcaster;
  limits: Limits;
}

export interface Relay {
  onConnect(connection: Connection): void;
  onMessage(connection: Connection, bytes: Uint8Array): void;
  onClose(connection: Connection): boolean;
}

export function createRelay(deps: RelayDeps): Relay {
  const { storage, broadcast, limits } = deps;

  const SYNC_DONE = new Uint8Array([MessageType.SyncDone]);
  const SNAPSHOT_REQUEST = new Uint8Array([MessageType.SnapshotRequest]);

  // who and log length at that moement
  let pending: { connectionID: string; upTo: number } | null = null;

  return {
    onConnect(connection) {
      for (const message of storage.readAll()) {
        connection.send(message);
      }
      connection.send(SYNC_DONE);
    },

    onMessage(connection, bytes) {
      if (bytes.length > limits.maxMessageBytes) return;

      switch (readType(bytes)) {
        case MessageType.Update:
          storage.append(bytes);
          broadcast.toOthers(connection, bytes);
          if (pending === null && storage.count() >= limits.snapshotAfter) {
            pending = { connectionID: connection.id, upTo: storage.count() };
            connection.send(SNAPSHOT_REQUEST);
          }
          return;

        case MessageType.Awareness:
          broadcast.toOthers(connection, bytes); // presence is live-only, never stored
          return;

        case MessageType.Snapshot:
          if (pending?.connectionID !== connection.id) return; // unrequested, or from the wrong client
          storage.replaceWithSnapshot(bytes, pending.upTo);
          pending = null;
          return;

        default:
          return; // empty, unknown, or not something a client may send
      }
    },

    onClose(connection) {
      if (pending?.connectionID === connection.id) {
        pending = null;
      }

      return broadcast.count() === 0;
    },
  };
}
