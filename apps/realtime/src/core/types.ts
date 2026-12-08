/** One connected client */
export interface Connection {
  id: string;
  /** for passing along local board */
  send(bytes: Uint8Array): void;
  close(code: number, reason: string): void;
}

/** Where the room's encrypted log lives */
export interface Storage {
  append(update: Uint8Array): void;
  /** Snapshot first (if any), then updates in arrival order */
  readAll(): Uint8Array[];
  /** Keeps the  */
  replaceWithSnapshot(snapshot: Uint8Array, upTo: number): void;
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
  maxMessageBytes: number; // updates and awareness
  maxSnapshotBytes: number; // snapshots can be much bigger than one update
  snapshotAfter: number; // ask for a snapshot once the log has this many updates
  snapshotTimeoutMs: number; // ask someone else if no snapshot arrives in time
  maxConnections: number;
  maxMessagesPerWindow: number;
  windowMs: number;
  maxLogEntries: number; // hard cap: well above snapshotAfter
}
