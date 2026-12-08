import type { Broadcaster, Connection, Limits, Storage } from "@/src/core/types";
import { readType, MessageType, CloseCode } from "@/src/core/protocol";

export interface RelayDeps {
  storage: Storage;
  broadcast: Broadcaster;
  limits: Limits;
  now: () => number;
}

export interface Relay {
  /** False when the room is full: the adapter must close the socket. */
  onConnect(connection: Connection): boolean;
  onMessage(connection: Connection, bytes: Uint8Array): void;
  onClose(connection: Connection): boolean;
}

export function createRelay({ storage, broadcast, limits, now }: RelayDeps): Relay {
  const SYNC_DONE = new Uint8Array([MessageType.SyncDone]);
  const SNAPSHOT_REQUEST = new Uint8Array([MessageType.SnapshotRequest]);

  let pending: { connectionID: string; upTo: number; askedAt: number } | null = null;
  const rates = new Map<string, { windowStart: number; count: number }>();
  const kicked = new Set<string>(); // closing: ignore anything still in flight

  function kick(connection: Connection, code: number, reason: string) {
    kicked.add(connection.id);
    if (pending?.connectionID === connection.id) pending = null;
    connection.close(code, reason);
  }

  function overRate(connection: Connection): boolean {
    const t = now();
    const rate = rates.get(connection.id);
    if (!rate || t - rate.windowStart >= limits.windowMs) {
      rates.set(connection.id, { windowStart: t, count: 1 });
      return false;
    }
    rate.count++;
    return rate.count > limits.maxMessagesPerWindow;
  }

  function askForSnapshot(connection: Connection) {
    if (pending === null && storage.count() >= limits.snapshotAfter) {
      pending = { connectionID: connection.id, upTo: storage.count(), askedAt: now() };
      connection.send(SNAPSHOT_REQUEST);
    }
  }

  return {
    onConnect(connection) {
      // the adapter accepted the socket already, so count() includes this one
      if (broadcast.count() > limits.maxConnections) return false;

      for (const message of storage.readAll()) {
        connection.send(message);
      }
      connection.send(SYNC_DONE);
      return true;
    },

    onMessage(connection, bytes) {
      if (kicked.has(connection.id)) return;

      if (overRate(connection)) {
        kick(connection, CloseCode.RateLimited, "Too many messages");
        return;
      }

      const type = readType(bytes);
      const max = type === MessageType.Snapshot ? limits.maxSnapshotBytes : limits.maxMessageBytes;

      if (bytes.length > max) {
        // the requested snapshot can't be stored: free the request so the next sender is asked
        if (type === MessageType.Snapshot && pending?.connectionID === connection.id) {
          kick(connection, CloseCode.TooBig, "Snapshot too large");
        }
        return;
      }

      switch (type) {
        case MessageType.Update:
          if (pending && now() - pending.askedAt >= limits.snapshotTimeoutMs) {
            pending = null;
          }
          askForSnapshot(connection);

          if (storage.count() >= limits.maxLogEntries) {
            // the asked client's own update will be inside its snapshot, so only others are kicked
            if (pending?.connectionID !== connection.id) {
              kick(connection, CloseCode.TryLater, "Room log is full");
            }
            return;
          }

          storage.append(bytes);
          broadcast.toOthers(connection, bytes);
          askForSnapshot(connection);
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
      rates.delete(connection.id);
      kicked.delete(connection.id);
      if (pending?.connectionID === connection.id) pending = null;

      return broadcast.count() === 0;
    },
  };
}
