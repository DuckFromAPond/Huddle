import * as Y from "yjs";
import { MessageType, frame, readType } from "./protocol";

export type SyncStatus = "connecting" | "synced" | "offline";

export interface SyncProviderOptions {
  /** Full room URL, e.g. ws://localhost:8787/rooms/<projectId> */
  url: string;
  onStatus?: (status: SyncStatus) => void;
  /** Called on every (re)connect once the relay has replayed the room. `roomWasEmpty`: nothing was replayed. */
  onSynced?: (roomWasEmpty: boolean) => void;
  /** Creates the socket. Defaults to the browser's WebSocket. */
  createSocket?: (url: string) => WebSocket;
}

export interface SyncProvider {
  readonly status: SyncStatus;
  /** Disconnect for good (stop session). Local data is untouched. */
  destroy(): void;
}

const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

/** navigator.onLine === false reliably means no network (true only means "some network"). */
const isBrowserOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Connects a Y.Doc to a relay room: sends local edits, applies remote ones, reconnects when dropped. */
export function createSyncProvider(doc: Y.Doc, options: SyncProviderOptions): SyncProvider {
  const { url, onStatus, onSynced, createSocket = (u) => new WebSocket(u) } = options;

  // tags updates that came from the relay, so the update listener doesn't send them back
  const remote = {};

  let ws: WebSocket | null = null;
  let status: SyncStatus = "offline";
  let retries = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;

  function setStatus(next: SyncStatus) {
    if (next === status) return;
    status = next;
    onStatus?.(next);
  }

  function send(bytes: Uint8Array<ArrayBuffer>) {
    if (ws?.readyState === WebSocket.OPEN) ws.send(bytes);
  }

  function apply(update: Uint8Array) {
    try {
      Y.applyUpdate(doc, update, remote);
    } catch {
      // a malformed update from a peer: drop it rather than crash
    }
  }

  function connect(isRetry = false) {
    if (!isRetry) setStatus("connecting");
    let replayed = 0;

    const socket = createSocket(url);
    socket.binaryType = "arraybuffer"; // the default "blob" would make every message async to read
    ws = socket;

    socket.onopen = () => {
      // Upload everything we have. Covers the first share and edits made while offline
      // (updates aren't queued while disconnected; this one message replaces the queue).
      // An empty doc sends nothing, so it can't make an empty room look like it exists.
      if (doc.store.clients.size > 0) {
        send(frame(MessageType.Update, Y.encodeStateAsUpdate(doc)));
      }
    };

    socket.onmessage = (event: MessageEvent) => {
      if (!(event.data instanceof ArrayBuffer)) return;
      const bytes = new Uint8Array(event.data);

      switch (readType(bytes)) {
        case MessageType.Update:
        case MessageType.Snapshot:
          replayed++;
          apply(bytes.subarray(1));
          return;
        case MessageType.SyncDone:
          retries = 0; // only a full sync counts as a healthy connection
          setStatus("synced");
          onSynced?.(replayed === 0);
          return;
        case MessageType.SnapshotRequest:
          // WebSockets deliver in order, so this state includes every update the relay sent before asking
          send(frame(MessageType.Snapshot, Y.encodeStateAsUpdate(doc)));
          return;
        default:
          return;
      }
    };

    socket.onclose = () => {
      if (ws === socket) ws = null;
      if (destroyed) return;
      setStatus("offline");
      scheduleReconnect();
    };
  }

  function scheduleReconnect() {
    // no internet: don't burn retries; the "online" listener reconnects when it's back
    if (isBrowserOffline()) return;

    // 1s, 2s, 4s... up to 30s, with jitter so many clients don't reconnect at the same moment
    const base = Math.min(MAX_RETRY_MS, MIN_RETRY_MS * 2 ** retries);
    retries++;
    retryTimer = setTimeout(() => connect(true), base * (0.5 + Math.random() / 2));
  }

  const onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === remote) return;
    send(frame(MessageType.Update, update)); // dropped while offline; the reconnect upload covers it
  };
  doc.on("update", onUpdate);

  // back online: retry now instead of waiting out the backoff
  const onOnline = () => {
    if (ws || destroyed) return;

    clearTimeout(retryTimer);
    retries = 0;
    connect(true);
  };

  if (typeof window !== "undefined") {
    window.addEventListener("online", onOnline);
  }
  connect();

  return {
    get status() {
      return status;
    },
    destroy() {
      destroyed = true;
      clearTimeout(retryTimer);

      if (typeof window !== "undefined") {
        window.removeEventListener("online", onOnline);
      }

      doc.off("update", onUpdate);
      ws?.close();
      ws = null;
      setStatus("offline");
    },
  };
}
