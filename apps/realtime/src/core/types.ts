/** One connected client */
export interface Connection {
  id: string;
  /** for passing along local board */
  send(bytes: Uint8Array): void;
}

/** Where the room's encrypted log lives */
export interface Storage {
  append(update: Uint8Array): void;
  /** Snapshot first (if any), then updates in arrival order */
  readAll(): Uint8Array[];
  /** Keeps the  */
  replaceWithSnapshot(snaptshot: Uint8Array, upTo: number): void;
  /** Number of updates since the last snapshot */
  count(): number;
  deleteAll(): void;
}

/** How the core reaches other clients in the room */
export interface Broadcaster {
  toOthers(sender: Connection, bytes: Uint8Array): void;
  count(): number; // count of connected clients for the empty-room grace period before disconnect
}

export interface Limits {
  maxMessageBytes: number; // reject anything bigger
  snapshotAfter: number;
}
