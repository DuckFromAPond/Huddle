/**
 * Copy of apps/realtime/src/core/protocol.ts + 'frame()' function.
 * NOTE: Keep the message types in sync with realtime side.
 * Every message is one type byte followed by the payload.
 */
export const MessageType = {
  /** a Yjs update */
  Update: 0,
  /** live presence so only forwarded, never stored */
  Awareness: 1,
  /** a full-state update that replaces older log entries */
  Snapshot: 2,
  /** the relay finished replaying the room's log */
  SyncDone: 3,
  /** the relay asks this client for a snapshot */
  SnapshotRequest: 4,
} as const;

export type MessageType = (typeof MessageType)[keyof typeof MessageType];

export const CloseCode = { TooBig: 1009 } as const;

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
