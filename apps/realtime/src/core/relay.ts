import type { Broadcaster, Connection, Limits, Storage } from "@/src/core/types";
import { readType, MessageType } from "@/src/core/protocol";

export interface RelayDeps {
  storage: Storage;
  broadcast: Broadcaster;
  limits: Limits;
}

export interface Relay {
  onMessage(conn: Connection, bytes: Uint8Array): void;
}

export function createRelay(deps: RelayDeps): Relay {
  const { storage, broadcast, limits } = deps;

  return {
    onMessage(connection, bytes) {
      if (bytes.length > limits.maxMessageBytes) return;

      switch (readType(bytes)) {
        case MessageType.Update:
          storage.append(bytes);
          broadcast.toOthers(connection, bytes);
          return;

        case MessageType.Awareness:
          broadcast.toOthers(connection, bytes); // presence is live-only, never stored
          return;

        default:
          return; // empty, unknown, or not something a client may send
      }
    },
  };
}
