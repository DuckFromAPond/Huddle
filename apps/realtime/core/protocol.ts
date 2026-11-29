/** First byte of every message. Everything after it is the payload. */
export const MessageType = {
  /** client -> server: append to log + broadcast */
  Update: 0,
  /** client -> server: broadcast only, never stored */
  Awareness: 1,
  /** client -> server: full state, replaces the log */
  Snapshot: 2,
  /** server -> client: log replay finished */
  SyncDone: 3,
  /** server -> one client: request for snapshot */
  SnapshotRequest: 4,
} as const;

export type MessageType = (typeof MessageType)[keyof typeof MessageType];

const VALUES = new Set<number>(Object.values(MessageType));

/** The message's type, or null if it's empty or the byte is unknown. */
export function readType(bytes: Uint8Array): MessageType | null {
  if (bytes.length === 0) {
    return null;
  }

  const t = bytes[0];
  return VALUES.has(t) ? (t as MessageType) : null;
}
