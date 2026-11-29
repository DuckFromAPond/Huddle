/** One connected client */
export interface Connect {
  id: string;
  send(bytes: Uint8Array): void;
}

/** Where the room's encrypted log lives */
export interface Storage {
  append(update: Uint8Array): void;
  /** Snapshot first (if any), then updates in arrival order */
  readAll(): Uint8Array[];
  replaceWithSnapshot(snaptshot: Uint8Array): void;
  /** Number of updates since the last snapshot */
  count(): number;
  deleteAll(): void;
}

/** How the core reaches other clients in the room */
export interface Broadcaster {
  toOther(send: Connect, bytes: Uint8Array): void;
  count(): number; // count of connected clients for the empty-room grace period before disconnect
}

export interface Limits {
  maxMessageBytes: number; // reject anything bigger
  snapshotAfter: number;
}
