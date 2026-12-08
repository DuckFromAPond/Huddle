import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createSyncProvider, type SyncStatus } from "@/lib/sync/provider";
import { MessageType, frame } from "@/lib/sync/protocol";

/** Stands in for a WebSocket. Tests drive it with open() / receive() / drop(). */
class FakeSocket {
  readyState = 0;
  binaryType = "blob";
  sent: Uint8Array[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public url: string) {}

  send(bytes: Uint8Array) {
    this.sent.push(bytes.slice());
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.();
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(bytes: Uint8Array) {
    this.onmessage?.({ data: Uint8Array.from(bytes).buffer });
  }
  drop() {
    this.close();
  }
}

const SYNC_DONE = frame(MessageType.SyncDone);

function setup(doc = new Y.Doc()) {
  const sockets: FakeSocket[] = [];
  const statuses: SyncStatus[] = [];
  const synced: boolean[] = [];
  const provider = createSyncProvider(doc, {
    url: "ws://relay/rooms/p1",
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

describe("SyncProvider", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("connects to the room with binaryType arraybuffer", () => {
    const { socket, provider } = setup();
    expect(socket().url).toBe("ws://relay/rooms/p1");
    expect(socket().binaryType).toBe("arraybuffer");
    expect(provider.status).toBe("connecting");
  });

  it("uploads the whole doc on open", () => {
    const doc = new Y.Doc();
    doc.getMap("meta").set("title", "Mine");
    const { socket } = setup(doc);
    socket().open();

    expect(socket().sent).toHaveLength(1);
    const [msg] = socket().sent;
    expect(msg[0]).toBe(MessageType.Update);
    const copy = new Y.Doc();
    Y.applyUpdate(copy, msg.subarray(1));
    expect(copy.getMap("meta").get("title")).toBe("Mine");
  });

  it("uploads nothing on open when the doc is empty (a joiner)", () => {
    const { socket } = setup();
    socket().open();
    expect(socket().sent).toEqual([]);
  });

  it("sends local edits as updates", () => {
    const { doc, socket } = setup();
    socket().open();
    doc.getMap("meta").set("title", "Edited");
    expect(socket().sent).toHaveLength(1);
    expect(socket().sent[0][0]).toBe(MessageType.Update);
  });

  it("applies remote updates and does not echo them back", () => {
    const { doc, socket } = setup();
    socket().open();
    socket().receive(remoteUpdate("From peer"));
    expect(doc.getMap("meta").get("title")).toBe("From peer");
    expect(socket().sent).toEqual([]);
  });

  it("is synced after SyncDone, and reports whether the room was empty", () => {
    const a = setup();
    a.socket().open();
    a.socket().receive(SYNC_DONE);
    expect(a.provider.status).toBe("synced");
    expect(a.synced).toEqual([true]);

    const b = setup();
    b.socket().open();
    b.socket().receive(remoteUpdate("x"));
    b.socket().receive(SYNC_DONE);
    expect(b.synced).toEqual([false]);
  });

  it("answers a snapshot request with its full state", () => {
    const doc = new Y.Doc();
    doc.getMap("meta").set("title", "Snap");
    const { socket } = setup(doc);
    socket().open();
    socket().sent = [];

    socket().receive(frame(MessageType.SnapshotRequest));
    const [msg] = socket().sent;
    expect(msg[0]).toBe(MessageType.Snapshot);
    const copy = new Y.Doc();
    Y.applyUpdate(copy, msg.subarray(1));
    expect(copy.getMap("meta").get("title")).toBe("Snap");
  });

  it("drops malformed updates without throwing", () => {
    const { doc, socket } = setup();
    socket().open();
    expect(() =>
      socket().receive(new Uint8Array([MessageType.Update, 255, 255, 255])),
    ).not.toThrow();
    expect(doc.getMap("meta").size).toBe(0);
  });

  it("goes offline when dropped, reconnects, and re-uploads edits made while offline", () => {
    const { doc, sockets, socket, provider } = setup();
    socket().open();
    socket().drop();
    expect(provider.status).toBe("offline");

    doc.getMap("meta").set("title", "Offline edit");
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
    expect(provider.status).toBe("offline");

    socket().open();
    const copy = new Y.Doc();
    Y.applyUpdate(copy, socket().sent[0].subarray(1));
    expect(copy.getMap("meta").get("title")).toBe("Offline edit");
  });

  it("destroy disconnects for good and stops sending", () => {
    const { doc, sockets, socket, provider } = setup();
    socket().open();
    provider.destroy();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(provider.status).toBe("offline");

    doc.getMap("meta").set("title", "after");
    expect(socket().sent).toEqual([]);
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
