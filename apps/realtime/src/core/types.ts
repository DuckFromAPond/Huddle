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
  replaceWithSnapshot(snapshot: Uint8Array, upTo: number): void;
  /** Number of updates since the last snapshot */
  count(): number;
  deleteAll(): void;
}

/** How the core reaches other clients in the room */
export interface Broadcaster {
  /** Send data to other user connected */
  toOthers(sender: Connection, bytes: Uint8Array): void;
  /** Count of connected clients for the empty-room grace period before disconnect */
  count(): number;
}

export interface Limits {
  /** size limit for each updates */
  maxMessageBytes: number;
  /** size limit for the entire saved board/project */
  maxSnapshotBytes: number;
  /** ask for a snapshot once the log hits snapshotAfter's limit */
  snapshotAfter: number;
  /** ask someone else if no snapshot arrives  */
  snapshotTimeoutMs: number;
  maxConnections: number;
  /** number limit for msg (e.g. 100 messages per window) */
  maxMessagesPerWindow: number;
  /** rate limit for msg (e.g. 100 messages per second) */
  windowMs: number;
  /** hard cap for log entries */
  maxLogEntries: number;
}
