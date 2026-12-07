/**
 * Copy of apps/realtime/src/core/protocol.ts, plus 'frame()'. Keep the message types in sync.
 * Every message is one type byte followed by the payload.
 */
export const MessageType = {
  Update: 0, // a Yjs update
  Awareness: 1, // live presence; forwarded, never stored (not used yet)
  Snapshot: 2, // a full-state update that replaces older log entries
  SyncDone: 3, // the relay finished replaying the room's log
  SnapshotRequest: 4, // the relay asks this client for a snapshot
} as const;

export type MessageType = (typeof MessageType)[keyof typeof MessageType];

const VALUES = new Set<number>(Object.values(MessageType));

export function readType(bytes: Uint8Array): MessageType | null {
  if (bytes.length === 0) {
    return null;
  }

  const type = bytes[0];
  return VALUES.has(type) ? (type as MessageType) : null;
}

/** Prefix payload with its type byte. */
export function frame(
  type: MessageType,
  payload: Uint8Array = new Uint8Array(),
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(payload.length + 1);

  out[0] = type;
  out.set(payload, 1);

  return out;
}
