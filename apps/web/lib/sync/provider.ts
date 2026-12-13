import * as Y from "yjs";
import {
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
  type Awareness,
} from "y-protocols/awareness";
import { CloseCode, MessageType, frame, readType } from "@/lib/sync/protocol";
import { plainCodec, type Codec } from "@/lib/sync/crypto";

export type SyncStatus = "connecting" | "synced" | "offline" | "too-large";

export interface SyncProviderOptions {
  /** Full room URL, e.g. ws://localhost:8787/rooms/<projectId> */
  url: string;
  onStatus?: (status: SyncStatus) => void;
  /** Called on every (re)connect once the relay has replayed the room. `roomWasEmpty`: nothing was replayed. */
  onSynced?: (roomWasEmpty: boolean) => void;
  /** Creates the socket. Defaults to the browser's WebSocket. */
  createSocket?: (url: string) => WebSocket;
  /** Encrypts payloads before sending and decrypts them on arrival. Defaults to none. */
  codec?: Codec;
  /** Calls `tick` regularly, even in background tabs; returns a stop function. Defaults to a Web Worker timer. */
  heartbeat?: (tick: () => void) => () => void;
  /** Presence (who's here). Shares state and applies everyone else's. */
  awareness?: Awareness;
}

export interface SyncProvider {
  readonly status: SyncStatus;
  /** Disconnect for good (stop session). Local data is untouched. */
  destroy(): void;
}

const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 30000;

/** navigator.onLine === false means no network (true only means "some network"). */
const isBrowserOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Page timers are throttled in background tabs; a dedicated worker's aren't, so presence keeps ticking. */
function workerHeartbeat(tick: () => void): () => void {
  if (typeof Worker === "undefined") return () => {}; // Node (unit tests), or no worker support
  const worker = new Worker(new URL("./heartbeat.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = tick;
  return () => worker.terminate();
}

/** Connects a Y.Doc to a relay room: sends local edits, applies remote ones, reconnects when dropped. */
export function createSyncProvider(doc: Y.Doc, options: SyncProviderOptions): SyncProvider {
  const {
    url,
    awareness,
    onStatus,
    onSynced,
    createSocket = (u) => new WebSocket(u),
    codec = plainCodec,
    heartbeat = workerHeartbeat,
  } = options;

  // tags updates that came from the relay, so the update listener doesn't send them back
  const remote = {};

  let ws: WebSocket | null = null;
  let status: SyncStatus = "offline";
  let retries = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;

  // keep messages in their original order.
  let outbox: Promise<void> = Promise.resolve();

  function setStatus(next: SyncStatus) {
    if (next === status) return;
    status = next;
    onStatus?.(next);
  }

  /** Encodes and sends on the socket that was open when this was called.
   * Dropped if it closed. */
  function send(type: MessageType, payload: Uint8Array) {
    const socket = ws;
    if (socket?.readyState !== WebSocket.OPEN) return; // offline: the reconnect upload covers it

    outbox = outbox
      .then(async () => {
        const body = await codec.encode(payload);
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(frame(type, body));
        }
      })
      .catch(() => {
        // an encoding failure drops the message, the next reconnect upload resends everything
      });
  }

  function apply(update: Uint8Array) {
    try {
      Y.applyUpdate(doc, update, remote);
    } catch {
      // a malformed update from a peer: drop it rather than crash
    }
  }

  /** Sends this client's presence (or its removal, when the local state is null). */
  function sendPresence() {
    if (awareness) {
      send(MessageType.Awareness, encodeAwarenessUpdate(awareness, [awareness.clientID]));
    }
  }

  /** Sends a final presence on a socket that's about to close. `null` = "I'm leaving". */
  function sendPresenceOn(socket: WebSocket | null, state: null) {
    if (!awareness || socket?.readyState !== WebSocket.OPEN) return;
    // encode a removal from a copy of the states, so the caller's awareness object is left untouched
    const states = new Map(awareness.getStates());
    if (state === null) states.delete(awareness.clientID);
    const update = encodeAwarenessUpdate(awareness, [awareness.clientID], states);
    outbox = outbox
      .then(async () => {
        const body = await codec.encode(update);
        if (socket.readyState === WebSocket.OPEN) socket.send(frame(MessageType.Awareness, body));
      })
      .catch(() => {});
  }

  /** Forget everyone else right away instead of waiting for timeouts. */
  function clearPeers() {
    if (!awareness) return;

    const others = [...awareness.getStates().keys()].filter((id) => id !== awareness.clientID);
    if (others.length > 0) {
      removeAwarenessStates(awareness, others, remote);
    }
  }

  function connect(isRetry = false) {
    if (!isRetry) {
      setStatus("connecting");
    }

    let received = 0;
    let inbox: Promise<void> = Promise.resolve();

    const socket = createSocket(url);
    socket.binaryType = "arraybuffer"; // the default "blob" would make every message async to read

    ws = socket;

    socket.onopen = () => {
      // Upload everything we have. Covers the first share and edits made while offline
      // (updates aren't queued while disconnected so the message replaces the queue).
      if (doc.store.clients.size > 0) {
        send(MessageType.Update, Y.encodeStateAsUpdate(doc));
      }

      sendPresence();
    };

    async function handle(bytes: Uint8Array) {
      if (destroyed) return;

      switch (readType(bytes)) {
        case MessageType.Update:
        case MessageType.Snapshot: {
          let update: Uint8Array;
          try {
            update = await codec.decode(bytes.subarray(1));
          } catch {
            return;
          }

          received++;
          apply(update);
          return;
        }
        case MessageType.SyncDone: {
          // queued behind every earlier message, so "synced" means they're all applied
          retries = 0;
          setStatus("synced");
          onSynced?.(received === 0);
          return;
        }
        case MessageType.Awareness: {
          if (!awareness) return;

          let update: Uint8Array;
          try {
            update = await codec.decode(bytes.subarray(1));
            applyAwarenessUpdate(awareness, update, remote);
          } catch {
            // wrong key or malformed: ignore it
          }
          return;
        }
        case MessageType.SnapshotRequest:
          // WebSockets deliver in order, so this state includes every update the relay sent before asking
          send(MessageType.Snapshot, Y.encodeStateAsUpdate(doc));
          return;
        default:
          return;
      }
    }

    socket.onmessage = (event: MessageEvent) => {
      if (!(event.data instanceof ArrayBuffer)) return;
      const bytes = new Uint8Array(event.data);
      inbox = inbox.then(() => handle(bytes)).catch(() => {});
    };

    socket.onclose = (event) => {
      if (ws === socket) {
        ws = null;
      }

      clearPeers();

      if (destroyed) return;

      // retrying would upload the same oversized project and get closed again
      if (event.code === CloseCode.TooBig) {
        setStatus("too-large");
        return;
      }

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
    send(MessageType.Update, update);
  };

  doc.on("update", onUpdate);

  const onAwarenessUpdate = (
    { added }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (!awareness) return;

    if (origin === remote) {
      // someone new appeared: tell them about us now, instead of at our next heartbeat (~15 s)
      if (added.some((id) => id !== awareness.clientID)) {
        sendPresence();
      }
      return;
    }
    // local changes and presence. never forward others' timeouts or removals
    if (origin === "local") {
      sendPresence();
    }
  };
  awareness?.on("update", onAwarenessUpdate);

  // closing the tab
  const onPageHide = () => sendPresenceOn(ws, null);
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", onPageHide);
  }

  // back online: retry now instead of waiting out the backoff
  const onOnline = () => {
    if (ws || destroyed || status === "too-large") return;

    clearTimeout(retryTimer);
    retries = 0;
    connect(true);
  };

  if (typeof window !== "undefined") {
    window.addEventListener("online", onOnline);
  }

  // keep our presence alive in background tabs: re-send it before peers' 30 s timeout drops us
  const stopHeartbeat = awareness
    ? heartbeat(() => {
        const state = awareness.getLocalState();
        if (state) awareness.setLocalState(state); // same state, fresh clock: emits "update", which we forward
      })
    : () => {};

  connect();

  return {
    get status() {
      return status;
    },

    destroy() {
      destroyed = true;
      clearTimeout(retryTimer);
      stopHeartbeat();

      if (typeof window !== "undefined") {
        window.removeEventListener("online", onOnline);
        window.removeEventListener("pagehide", onPageHide);
      }

      doc.off("update", onUpdate);

      const socket = ws;
      ws = null;

      // send final presence before leaving and closing
      if (awareness) {
        sendPresenceOn(socket, null);
        awareness.off("update", onAwarenessUpdate);
        clearPeers();
      }

      void outbox.finally(() => socket?.close());
      setStatus("offline");
    },
  };
}
