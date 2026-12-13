import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createSyncProvider, type SyncStatus, type SyncProviderOptions } from "@/lib/sync/provider";
import { CloseCode, MessageType, frame } from "@/lib/sync/protocol";
import { aesCodec, generateSessionKey, type Codec } from "@/lib/sync/crypto";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";

/** Stands in for a WebSocket */
class FakeSocket {
  readyState = 0;
  binaryType = "blob";
  sent: Uint8Array[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;

  constructor(public url: string) {}

  send(bytes: Uint8Array) {
    this.sent.push(bytes.slice());
  }

  close(code = 1000) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code });
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(bytes: Uint8Array) {
    this.onmessage?.({ data: Uint8Array.from(bytes).buffer });
  }

  drop(code = 1006) {
    this.close(code);
  }
}

const SYNC_DONE = frame(MessageType.SyncDone);

/** Lets queued sends/receives finish (they're promise chains) */
async function flush() {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

function setup(doc = new Y.Doc(), codec?: Codec) {
  const sockets: FakeSocket[] = [];
  const statuses: SyncStatus[] = [];
  const synced: boolean[] = [];
  const provider = createSyncProvider(doc, {
    url: "ws://relay/rooms/p1",
    codec,
    createSocket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s as unknown as WebSocket;
    },
    onStatus: (s) => statuses.push(s),
    onSynced: (empty) => synced.push(empty),
  });
  const socket = () => sockets[sockets.length - 1];
  return { doc, provider, sockets, socket, statuses, synced };
}

/** A real Yjs update from another doc, framed as the relay would send it. */
function remoteUpdate(title: string) {
  const other = new Y.Doc();
  other.getMap("meta").set("title", title);
  return frame(MessageType.Update, Y.encodeStateAsUpdate(other));
}

function titleOf(update: Uint8Array) {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, update);
  return copy.getMap("meta").get("title");
}

describe("SyncProvider", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("connects to the room with binaryType arraybuffer", () => {
    const { socket, provider } = setup();
    expect(socket().url).toBe("ws://relay/rooms/p1");
    expect(socket().binaryType).toBe("arraybuffer");
    expect(provider.status).toBe("connecting");
  });

  it("uploads the whole doc on open", async () => {
    const doc = new Y.Doc();
    doc.getMap("meta").set("title", "Mine");
    const { socket } = setup(doc);
    socket().open();
    await flush();

    expect(socket().sent).toHaveLength(1);
    const [msg] = socket().sent;
    expect(msg[0]).toBe(MessageType.Update);
    expect(titleOf(msg.subarray(1))).toBe("Mine");
  });

  it("uploads nothing on open when the doc is empty (a joiner)", async () => {
    const { socket } = setup();
    socket().open();
    await flush();
    expect(socket().sent).toEqual([]);
  });

  it("sends local edits as updates", async () => {
    const { doc, socket } = setup();
    socket().open();
    doc.getMap("meta").set("title", "Edited");
    await flush();
    expect(socket().sent).toHaveLength(1);
    expect(socket().sent[0][0]).toBe(MessageType.Update);
  });

  it("applies remote updates and does not echo them back", async () => {
    const { doc, socket } = setup();
    socket().open();
    socket().receive(remoteUpdate("From peer"));
    await flush();
    expect(doc.getMap("meta").get("title")).toBe("From peer");
    expect(socket().sent).toEqual([]);
  });

  it("is synced after SyncDone, and reports whether the room was empty", async () => {
    const a = setup();
    a.socket().open();
    a.socket().receive(SYNC_DONE);
    await flush();
    expect(a.provider.status).toBe("synced");
    expect(a.synced).toEqual([true]);

    const b = setup();
    b.socket().open();
    b.socket().receive(remoteUpdate("x"));
    b.socket().receive(SYNC_DONE);
    await flush();
    expect(b.synced).toEqual([false]);
  });

  it("answers a snapshot request with its full state", async () => {
    const doc = new Y.Doc();
    doc.getMap("meta").set("title", "Snap");
    const { socket } = setup(doc);
    socket().open();
    await flush();
    socket().sent = [];

    socket().receive(frame(MessageType.SnapshotRequest));
    await flush();
    const [msg] = socket().sent;
    expect(msg[0]).toBe(MessageType.Snapshot);
    expect(titleOf(msg.subarray(1))).toBe("Snap");
  });

  it("drops malformed updates without throwing", async () => {
    const { doc, socket } = setup();
    socket().open();
    socket().receive(new Uint8Array([MessageType.Update, 255, 255, 255]));
    await flush();
    expect(doc.getMap("meta").size).toBe(0);
  });

  it("goes offline when dropped, keeps showing offline while retrying, and re-uploads offline edits", async () => {
    const { doc, sockets, socket, provider } = setup();
    socket().open();
    socket().drop();
    expect(provider.status).toBe("offline");

    doc.getMap("meta").set("title", "Offline edit");
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
    expect(provider.status).toBe("offline"); // retries don't flicker back to "connecting"

    socket().open();
    await flush();
    expect(titleOf(socket().sent[0].subarray(1))).toBe("Offline edit");
  });

  it("destroy disconnects for good and stops sending", async () => {
    const { doc, sockets, socket, provider } = setup();
    socket().open();
    provider.destroy();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(provider.status).toBe("offline");

    doc.getMap("meta").set("title", "after");
    await flush();
    expect(socket().sent).toEqual([]);
  });

  it("keeps messages in order even when encoding finishes out of order", async () => {
    // first message is slow to encode, second is fast: they must still go out first, second
    let calls = 0;
    const slowFirst: Codec = {
      encode: async (plain) => {
        if (calls++ === 0) await new Promise((r) => setTimeout(r, 50));
        return plain.slice();
      },
      decode: async (data) => data,
    };
    const { doc, socket } = setup(new Y.Doc(), slowFirst);
    socket().open();
    doc.getMap("meta").set("title", "first");
    doc.getMap("meta").set("title", "second");
    await vi.advanceTimersByTimeAsync(50);
    await flush();

    expect(socket().sent).toHaveLength(2);
    const replay = new Y.Doc();
    for (const m of socket().sent) Y.applyUpdate(replay, m.subarray(1));
    expect(replay.getMap("meta").get("title")).toBe("second");
    expect(titleOf(socket().sent[0].subarray(1))).toBe("first");
  });

  describe("browser offline / online", () => {
    let fakeWindow: EventTarget;
    beforeEach(() => {
      fakeWindow = new EventTarget();
      vi.stubGlobal("window", fakeWindow);
      vi.stubGlobal("navigator", { onLine: true });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("doesn't retry while the browser is offline", () => {
      const { sockets, socket } = setup();
      socket().open();
      vi.stubGlobal("navigator", { onLine: false });
      socket().drop();
      vi.advanceTimersByTime(60_000);
      expect(sockets).toHaveLength(1);
    });

    it("reconnects immediately when the browser comes back online", () => {
      const { sockets, socket } = setup();
      socket().open();
      vi.stubGlobal("navigator", { onLine: false });
      socket().drop();

      vi.stubGlobal("navigator", { onLine: true });
      fakeWindow.dispatchEvent(new Event("online"));
      expect(sockets).toHaveLength(2);
    });

    it("stops listening for online after destroy", () => {
      const { sockets, socket, provider } = setup();
      socket().open();
      provider.destroy();
      fakeWindow.dispatchEvent(new Event("online"));
      expect(sockets).toHaveLength(1);
    });
  });
});

describe("SyncProvider with encryption", () => {
  // real WebCrypto resolves on its own schedule, so these use real timers and wait for results
  const settle = () => new Promise((r) => setTimeout(r, 30));

  it("sends ciphertext only: the relay can't read the title", async () => {
    const { key } = await generateSessionKey();
    const doc = new Y.Doc();
    doc.getMap("meta").set("title", "Secret plans");
    const { socket } = setup(doc, aesCodec(key));
    socket().open();
    await settle();

    const [msg] = socket().sent;
    expect(msg[0]).toBe(MessageType.Update); // the type byte stays readable for routing
    expect(new TextDecoder().decode(msg)).not.toContain("Secret");
  });

  it("two peers with the same key sync through the (blind) relay", async () => {
    const { key } = await generateSessionKey();
    const a = setup(new Y.Doc(), aesCodec(key));
    const b = setup(new Y.Doc(), aesCodec(key));
    a.socket().open();
    b.socket().open();

    a.doc.getMap("meta").set("title", "Shared");
    await settle();
    // the relay just forwards bytes it can't read
    for (const m of a.socket().sent) b.socket().receive(m);
    await settle();

    expect(b.doc.getMap("meta").get("title")).toBe("Shared");
  });

  it("ignores messages made with another key, and reports the room as empty", async () => {
    const mine = await generateSessionKey();
    const theirs = await generateSessionKey();

    const sender = setup(new Y.Doc(), aesCodec(theirs.key));
    sender.doc.getMap("meta").set("title", "Not for you");
    sender.socket().open();
    await settle();

    const joiner = setup(new Y.Doc(), aesCodec(mine.key));
    joiner.socket().open();
    for (const m of sender.socket().sent) joiner.socket().receive(m);
    joiner.socket().receive(SYNC_DONE);
    await settle();

    expect(joiner.doc.getMap("meta").size).toBe(0);
    expect(joiner.synced).toEqual([true]); // nothing readable = treat like an empty room
  });

  it("reports synced only after every earlier message is decrypted and applied", async () => {
    const { key } = await generateSessionKey();
    const codec = aesCodec(key);
    const other = new Y.Doc();
    other.getMap("meta").set("title", "Replayed");
    const sealed = frame(MessageType.Update, await codec.encode(Y.encodeStateAsUpdate(other)));

    const titleAtSync: unknown[] = [];
    const doc = new Y.Doc();
    createSyncProvider(doc, {
      url: "ws://relay/rooms/p1",
      codec,
      createSocket: (url) => {
        const s = new FakeSocket(url);
        queueMicrotask(() => {
          s.open();
          s.receive(sealed);
          s.receive(SYNC_DONE);
        });
        return s as unknown as WebSocket;
      },
      onSynced: () => titleAtSync.push(doc.getMap("meta").get("title")),
    });
    await settle();

    expect(titleAtSync).toEqual(["Replayed"]);
  });
});

describe("relay refuses the size", () => {
  afterEach(() => vi.useRealTimers());

  it("reports too-large and does not reconnect", async () => {
    vi.useFakeTimers();
    const { sockets, socket, statuses } = setup();
    socket().open();

    socket().drop(CloseCode.TooBig);
    await vi.advanceTimersByTimeAsync(60_000); // longer than the longest backoff

    expect(statuses.at(-1)).toBe("too-large");
    expect(sockets).toHaveLength(1);
  });
});

describe("SyncProvider presence (awareness)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function withPresence(name: string, heartbeat?: SyncProviderOptions["heartbeat"]) {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    awareness.setLocalState({ user: { id: name, name, color: "#007190" }, card: null });
    const sockets: FakeSocket[] = [];
    const provider = createSyncProvider(doc, {
      url: "ws://relay/rooms/r",
      awareness,
      heartbeat,
      createSocket: (url) => {
        const s = new FakeSocket(url);
        sockets.push(s);
        return s as unknown as WebSocket;
      },
    });
    const socket = () => sockets[sockets.length - 1];
    const presenceSent = () => socket().sent.filter((m) => m[0] === MessageType.Awareness);
    return { doc, awareness, provider, socket, presenceSent };
  }

  /** Decode the presence messages a socket sent, as a peer would see them. */
  function namesSeenFrom(messages: Uint8Array[]) {
    const peer = new Awareness(new Y.Doc());
    for (const m of messages) applyAwarenessUpdate(peer, m.subarray(1), "test");
    const names = [...peer.getStates().entries()]
      .filter(([id]) => id !== peer.clientID)
      .map(([, s]) => (s as { user: { name: string } }).user.name);
    peer.destroy();
    return names;
  }

  it("announces itself when the connection opens", async () => {
    const a = withPresence("Otter");
    a.socket().open();
    await flush();
    expect(namesSeenFrom(a.presenceSent())).toEqual(["Otter"]);
    a.awareness.destroy();
  });

  it("sends changes to its own presence", async () => {
    const a = withPresence("Otter");
    a.socket().open();
    await flush();
    a.socket().sent = [];
    a.awareness.setLocalStateField("card", "card-1");
    await flush();
    expect(a.presenceSent()).toHaveLength(1);
    a.awareness.destroy();
  });

  it("shows peers it hears about, and replies so newcomers learn about it", async () => {
    const a = withPresence("Otter");
    const b = withPresence("Kettle");
    b.socket().open();
    await flush();
    b.socket().sent = [];

    b.socket().receive(
      frame(MessageType.Awareness, encodeAwarenessUpdate(a.awareness, [a.awareness.clientID])),
    );
    await flush();

    const seenByB = [...b.awareness.getStates().values()].map(
      (s) => (s as { user: { name: string } }).user.name,
    );
    expect(seenByB).toContain("Otter");
    expect(namesSeenFrom(b.presenceSent())).toEqual(["Kettle"]); // b replied to the newcomer
    a.awareness.destroy();
    b.awareness.destroy();
  });

  it("only ever sends its own presence, never other people's", async () => {
    const a = withPresence("Otter");
    a.socket().open();
    await flush();
    const other = new Awareness(new Y.Doc());
    other.setLocalState({ user: { id: "x", name: "Kettle", color: "#007190" }, card: null });
    a.socket().receive(
      frame(MessageType.Awareness, encodeAwarenessUpdate(other, [other.clientID])),
    );
    await flush();
    expect(namesSeenFrom(a.presenceSent())).toEqual(["Otter"]);
    other.destroy();
    a.awareness.destroy();
  });

  it("says goodbye on destroy, so peers drop it right away", async () => {
    const a = withPresence("Otter");
    a.socket().open();
    await flush();
    const peer = new Awareness(new Y.Doc());
    for (const m of a.presenceSent()) applyAwarenessUpdate(peer, m.subarray(1), "test");
    expect(peer.getStates().has(a.awareness.clientID)).toBe(true);

    a.socket().sent = [];
    a.provider.destroy();
    await flush();
    for (const m of a.presenceSent()) applyAwarenessUpdate(peer, m.subarray(1), "test");
    expect(peer.getStates().has(a.awareness.clientID)).toBe(false);
    expect(a.socket().readyState).toBe(3); // closed after the goodbye went out
    expect(a.awareness.getLocalState()).not.toBeNull(); // the caller's awareness is left alone
    peer.destroy();
    a.awareness.destroy();
  });

  it("forgets everyone else when the connection drops", async () => {
    const a = withPresence("Otter");
    a.socket().open();
    const other = new Awareness(new Y.Doc());
    other.setLocalState({ user: { id: "x", name: "Kettle", color: "#007190" }, card: null });
    a.socket().receive(
      frame(MessageType.Awareness, encodeAwarenessUpdate(other, [other.clientID])),
    );
    await flush();
    expect(a.awareness.getStates().size).toBe(2);
    a.socket().drop();
    expect(a.awareness.getStates().size).toBe(1);
    other.destroy();
    a.awareness.destroy();
  });

  it("encrypts presence too: names never travel in the clear", async () => {
    vi.useRealTimers();
    const { key } = await generateSessionKey();
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    awareness.setLocalState({
      user: { id: "1", name: "Secret Name", color: "#007190" },
      card: null,
    });
    const s = new FakeSocket("ws://relay/rooms/r");
    createSyncProvider(doc, {
      url: "x",
      awareness,
      codec: aesCodec(key),
      createSocket: () => s as unknown as WebSocket,
    });
    s.open();
    await new Promise((r) => setTimeout(r, 30));
    const presence = s.sent.filter((m) => m[0] === MessageType.Awareness);
    expect(presence.length).toBeGreaterThan(0);
    for (const m of presence) expect(new TextDecoder().decode(m)).not.toContain("Secret");
    awareness.destroy();
  });

  it("re-sends its presence on every heartbeat, so a background tab isn't timed out", async () => {
    let tick = () => {};
    let stopped = false;
    const a = withPresence("Heron", (t) => {
      tick = t;
      return () => {
        stopped = true;
      };
    });
    a.socket().open();
    await flush();
    a.socket().sent = [];

    tick(); // what the worker does every 10 s
    await flush();
    expect(namesSeenFrom(a.presenceSent())).toEqual(["Heron"]);

    a.provider.destroy();
    expect(stopped).toBe(true); // no leaked worker after stop session
    a.awareness.destroy();
  });
});
