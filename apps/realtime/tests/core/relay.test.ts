import { describe, expect, it } from "vitest";
import { createRelay } from "@/src/core/relay";
import { FakeRoom, MemoryStorage, msg } from "@/tests/core/fakes-helper";
import type { Limits } from "@/src/core/types";
import { CloseCode, MessageType } from "@/src/core/protocol";

function setup(limits: Partial<Limits> = {}) {
  const storage = new MemoryStorage();
  const room = new FakeRoom();
  const clock = { t: 0 };
  const relay = createRelay({
    storage,
    broadcast: room,
    now: () => clock.t,
    limits: {
      maxMessageBytes: 1024,
      maxSnapshotBytes: 4096,
      snapshotAfter: 200,
      snapshotTimeoutMs: 30_000,
      maxConnections: 50,
      maxMessagesPerWindow: 100,
      windowMs: 1000,
      maxLogEntries: 2000,
      ...limits,
    },
  });
  return { storage, room, relay, clock };
}

describe("UPDATE", () => {
  it("is stored in the log", () => {
    const { storage, room, relay } = setup();
    const alice = room.join("alice");
    const update = msg(MessageType.Update, 1, 2, 3);

    relay.onMessage(alice, update);

    expect(storage.readAll()).toEqual([update]);
  });

  it("is sent to everyone except the sender", () => {
    const { room, relay } = setup();
    const alice = room.join("alice");
    const bob = room.join("bob");
    const carol = room.join("carol");
    const update = msg(MessageType.Update, 1, 2, 3);

    relay.onMessage(alice, update);

    expect(bob.sent).toEqual([update]);
    expect(carol.sent).toEqual([update]);
    expect(alice.sent).toEqual([]);
  });

  it("keeps arrival order in the log", () => {
    const { storage, room, relay } = setup();
    const alice = room.join("alice");
    const first = msg(MessageType.Update, 1);
    const second = msg(MessageType.Update, 2);

    relay.onMessage(alice, first);
    relay.onMessage(alice, second);

    expect(storage.readAll()).toEqual([first, second]);
  });
});

describe("AWARENESS", () => {
  it("is sent to everyone except the sender", () => {
    const { room, relay } = setup();
    const alice = room.join("alice");
    const bob = room.join("bob");
    const awareness = msg(MessageType.Awareness, 7);

    relay.onMessage(alice, awareness);

    expect(bob.sent).toEqual([awareness]);
    expect(alice.sent).toEqual([]);
  });

  it("is never stored", () => {
    const { storage, room, relay } = setup();
    const alice = room.join("alice");

    relay.onMessage(alice, msg(MessageType.Awareness, 7));

    expect(storage.readAll()).toEqual([]);
  });
});

describe("invalid messages are dropped", () => {
  function expectDropped(bytes: Uint8Array) {
    const { storage, room, relay } = setup();
    const alice = room.join("alice");
    const bob = room.join("bob");

    relay.onMessage(alice, bytes);

    expect(storage.readAll()).toEqual([]);
    expect(bob.sent).toEqual([]);
  }

  it("drops an empty message", () => {
    expectDropped(new Uint8Array());
  });

  it("drops an unknown type", () => {
    expectDropped(new Uint8Array([99, 1, 2]));
  });

  it("drops server-only types sent by a client", () => {
    expectDropped(msg(MessageType.SyncDone));
    expectDropped(msg(MessageType.SnapshotRequest));
  });
});

describe("oversized message", () => {
  function sendTooBig() {
    const { storage, room, relay } = setup();
    const alice = room.join("alice");
    const bob = room.join("bob");
    const tooBig = new Uint8Array(1025); // limit in setup() is 1024
    tooBig[0] = MessageType.Update;
    relay.onMessage(alice, tooBig);
    return { storage, alice, bob };
  }

  it("is not stored or forwarded", () => {
    const { storage, bob } = sendTooBig();
    expect(storage.readAll()).toEqual([]);
    expect(bob.sent).toEqual([]);
  });

  it("closes the sender with TooBig", () => {
    const { alice } = sendTooBig();
    expect(alice.closed?.code).toBe(CloseCode.TooBig);
  });
});

describe("onConnect", () => {
  it("replays the stored log to the new client, then sends SyncDone", () => {
    const { room, relay } = setup();
    const alice = room.join("alice");
    const first = msg(MessageType.Update, 1);
    const second = msg(MessageType.Update, 2);
    relay.onMessage(alice, first);
    relay.onMessage(alice, second);

    const bob = room.join("bob");
    relay.onConnect(bob);

    expect(bob.sent).toEqual([first, second, msg(MessageType.SyncDone)]);
  });

  it("sends nothing to anyone else", () => {
    const { room, relay } = setup();
    const alice = room.join("alice");
    relay.onMessage(alice, msg(MessageType.Update, 1));

    const bob = room.join("bob");
    relay.onConnect(bob);

    expect(alice.sent).toEqual([]);
  });

  it("sends the snapshot before later updates", () => {
    const { storage, room, relay } = setup();
    const snapshot = msg(MessageType.Snapshot, 9);
    const later = msg(MessageType.Update, 1);
    storage.replaceWithSnapshot(snapshot, 0);
    storage.append(later);

    const bob = room.join("bob");
    relay.onConnect(bob);

    expect(bob.sent).toEqual([snapshot, later, msg(MessageType.SyncDone)]);
  });

  it("sends only SyncDone when the room is empty", () => {
    const { room, relay } = setup();
    const bob = room.join("bob");

    relay.onConnect(bob);

    expect(bob.sent).toEqual([msg(MessageType.SyncDone)]);
  });
});

describe("snapshot request", () => {
  it("asks the sender for a snapshot when the log reaches snapshotAfter", () => {
    const { room, relay } = setup({ snapshotAfter: 2 });
    const alice = room.join("alice");

    relay.onMessage(alice, msg(MessageType.Update, 1));
    expect(alice.sent).toEqual([]);

    relay.onMessage(alice, msg(MessageType.Update, 2));
    expect(alice.sent).toEqual([msg(MessageType.SnapshotRequest)]);
  });

  it("asks only once while a request is pending", () => {
    const { room, relay } = setup({ snapshotAfter: 2 });
    const alice = room.join("alice");

    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2));
    relay.onMessage(alice, msg(MessageType.Update, 3));

    expect(alice.sent).toEqual([msg(MessageType.SnapshotRequest)]);
  });
});

describe("snapshot", () => {
  // Alice sends 2 updates, so the relay asks her for a snapshot (upTo = 2).
  function requested() {
    const ctx = setup({ snapshotAfter: 2 });
    const alice = ctx.room.join("alice");
    const bob = ctx.room.join("bob");
    ctx.relay.onMessage(alice, msg(MessageType.Update, 1));
    ctx.relay.onMessage(alice, msg(MessageType.Update, 2));
    return { ...ctx, alice, bob };
  }

  it("replaces the log up to the request and keeps later updates", () => {
    const { storage, relay, alice, bob } = requested();
    const late = msg(MessageType.Update, 3);
    relay.onMessage(bob, late); // arrives while alice builds the snapshot

    const snapshot = msg(MessageType.Snapshot, 9);
    relay.onMessage(alice, snapshot);

    expect(storage.readAll()).toEqual([snapshot, late]);
  });

  it("is not broadcast", () => {
    const { relay, alice, bob } = requested();
    bob.sent = []; // forget the two updates bob already received

    relay.onMessage(alice, msg(MessageType.Snapshot, 9));

    expect(bob.sent).toEqual([]);
  });

  it("is dropped if nobody asked for it", () => {
    const { storage, room, relay } = setup();
    const alice = room.join("alice");
    relay.onMessage(alice, msg(MessageType.Update, 1));

    relay.onMessage(alice, msg(MessageType.Snapshot, 9));

    expect(storage.readAll()).toEqual([msg(MessageType.Update, 1)]);
  });

  it("is dropped if it comes from someone other than who we asked", () => {
    const { storage, relay, bob } = requested();
    const before = storage.readAll();

    relay.onMessage(bob, msg(MessageType.Snapshot, 9));

    expect(storage.readAll()).toEqual(before);
  });
});

describe("onClose", () => {
  it("reports an empty room when the last connection leaves", () => {
    const { room, relay } = setup();
    const alice = room.join("alice");

    room.leave(alice);
    expect(relay.onClose(alice)).toBe(true);
  });

  it("reports an occupied room while others remain", () => {
    const { room, relay } = setup();
    const alice = room.join("alice");
    room.join("bob");

    room.leave(alice);
    expect(relay.onClose(alice)).toBe(false);
  });

  it("re-requests a snapshot from someone else if the asked client leaves", () => {
    const { room, relay } = setup({ snapshotAfter: 2 });
    const alice = room.join("alice");
    const bob = room.join("bob");
    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2)); // request goes to alice

    room.leave(alice);
    relay.onClose(alice);
    bob.sent = [];
    relay.onMessage(bob, msg(MessageType.Update, 3)); // log is still long

    expect(bob.sent).toEqual([msg(MessageType.SnapshotRequest)]);
  });
});

describe("connection cap", () => {
  it("lets clients join up to maxConnections", () => {
    const { room, relay } = setup({ maxConnections: 2 });
    expect(relay.onConnect(room.join("alice"))).toBe(true);
    expect(relay.onConnect(room.join("bob"))).toBe(true);
  });

  it("refuses the client past maxConnections and sends it nothing", () => {
    const { room, relay } = setup({ maxConnections: 2 });
    relay.onConnect(room.join("alice"));
    relay.onConnect(room.join("bob"));

    const carol = room.join("carol"); // count() is now 3, like the adapter after acceptWebSocket
    expect(relay.onConnect(carol)).toBe(false);
    expect(carol.sent).toEqual([]);
  });
});

describe("rate limit", () => {
  it("closes a client that sends more than maxMessagesPerWindow", () => {
    const { storage, room, relay } = setup({ maxMessagesPerWindow: 3, windowMs: 1000 });
    const alice = room.join("alice");
    const bob = room.join("bob");

    for (let i = 0; i < 3; i++) relay.onMessage(alice, msg(MessageType.Update, i));
    expect(alice.closed).toBeNull();

    relay.onMessage(alice, msg(MessageType.Update, 99));

    expect(alice.closed?.code).toBe(CloseCode.RateLimited);
    expect(storage.count()).toBe(3); // the 4th was dropped
    expect(bob.sent).toHaveLength(3); // and not forwarded
  });

  it("counts awareness messages too", () => {
    const { room, relay } = setup({ maxMessagesPerWindow: 2 });
    const alice = room.join("alice");

    relay.onMessage(alice, msg(MessageType.Awareness, 1));
    relay.onMessage(alice, msg(MessageType.Awareness, 2));
    relay.onMessage(alice, msg(MessageType.Awareness, 3));

    expect(alice.closed?.code).toBe(CloseCode.RateLimited);
  });

  it("starts a fresh count after windowMs", () => {
    const { storage, room, relay, clock } = setup({ maxMessagesPerWindow: 2, windowMs: 1000 });
    const alice = room.join("alice");

    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2));
    clock.t = 1000;
    relay.onMessage(alice, msg(MessageType.Update, 3));

    expect(alice.closed).toBeNull();
    expect(storage.count()).toBe(3);
  });

  it("counts each client separately", () => {
    const { room, relay } = setup({ maxMessagesPerWindow: 2 });
    const alice = room.join("alice");
    const bob = room.join("bob");

    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2));
    relay.onMessage(bob, msg(MessageType.Update, 3));

    expect(bob.closed).toBeNull();
  });

  it("forgets a client's count when it disconnects", () => {
    const { room, relay } = setup({ maxMessagesPerWindow: 2 });
    const alice = room.join("alice");
    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2));
    room.leave(alice);
    relay.onClose(alice);

    const again = room.join("alice"); // same id, new connection
    relay.onMessage(again, msg(MessageType.Update, 3));

    expect(again.closed).toBeNull();
  });
});

describe("log cap", () => {
  // snapshotAfter 2 → alice is asked at 2 updates and never answers
  function ignoredRequest() {
    const ctx = setup({ snapshotAfter: 2, maxLogEntries: 5 });
    const alice = ctx.room.join("alice");
    const bob = ctx.room.join("bob");
    for (let i = 0; i < 5; i++) ctx.relay.onMessage(alice, msg(MessageType.Update, i));
    return { ...ctx, alice, bob };
  }

  it("drops updates once the log reaches maxLogEntries without a snapshot", () => {
    const { storage, relay, bob } = ignoredRequest();
    relay.onMessage(bob, msg(MessageType.Update, 42));
    expect(storage.count()).toBe(5);
  });

  it("closes the sender of the dropped update", () => {
    const { relay, bob } = ignoredRequest();
    relay.onMessage(bob, msg(MessageType.Update, 42));
    expect(bob.closed?.code).toBe(CloseCode.TryLater);
  });

  it("accepts updates again after the snapshot arrives", () => {
    const { storage, relay, alice, bob } = ignoredRequest();
    relay.onMessage(alice, msg(MessageType.Snapshot, 9));
    relay.onMessage(bob, msg(MessageType.Update, 42));
    expect(storage.readAll().at(-1)).toEqual(msg(MessageType.Update, 42));
  });
});

describe("oversized snapshot", () => {
  function requested(limits: Partial<Limits>) {
    const ctx = setup({ snapshotAfter: 2, ...limits });
    const alice = ctx.room.join("alice");
    const bob = ctx.room.join("bob");
    ctx.relay.onMessage(alice, msg(MessageType.Update, 1));
    ctx.relay.onMessage(alice, msg(MessageType.Update, 2));
    return { ...ctx, alice, bob };
  }

  function bytesOf(type: MessageType, length: number) {
    const b = new Uint8Array(length);
    b[0] = type;
    return b;
  }

  it("accepts a snapshot bigger than maxMessageBytes but within maxSnapshotBytes", () => {
    const { storage, relay, alice } = requested({ maxMessageBytes: 16, maxSnapshotBytes: 64 });
    const snapshot = bytesOf(MessageType.Snapshot, 32);

    relay.onMessage(alice, snapshot);

    expect(storage.readAll()).toEqual([snapshot]);
  });

  it("rejects a snapshot over maxSnapshotBytes and closes the sender", () => {
    const { storage, relay, alice } = requested({ maxMessageBytes: 16, maxSnapshotBytes: 64 });
    const before = storage.readAll();

    relay.onMessage(alice, bytesOf(MessageType.Snapshot, 65));

    expect(storage.readAll()).toEqual(before);
    expect(alice.closed?.code).toBe(CloseCode.TooBig);
  });

  it("asks someone else after rejecting it", () => {
    const { relay, alice, bob } = requested({ maxMessageBytes: 16, maxSnapshotBytes: 64 });
    relay.onMessage(alice, bytesOf(MessageType.Snapshot, 65));
    bob.sent = [];

    relay.onMessage(bob, msg(MessageType.Update, 3));

    expect(bob.sent).toEqual([msg(MessageType.SnapshotRequest)]);
  });
});

describe("snapshot request timeout", () => {
  it("moves the request to the next sender after snapshotTimeoutMs", () => {
    const { room, relay, clock } = setup({ snapshotAfter: 2, snapshotTimeoutMs: 1000 });
    const alice = room.join("alice");
    const bob = room.join("bob");
    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2)); // asked at t=0
    bob.sent = [];

    clock.t = 1000;
    relay.onMessage(bob, msg(MessageType.Update, 3));

    expect(bob.sent).toEqual([msg(MessageType.SnapshotRequest)]);
  });

  it("does not move it before the timeout", () => {
    const { room, relay, clock } = setup({ snapshotAfter: 2, snapshotTimeoutMs: 1000 });
    const alice = room.join("alice");
    const bob = room.join("bob");
    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2));
    bob.sent = [];

    clock.t = 999;
    relay.onMessage(bob, msg(MessageType.Update, 3));

    expect(bob.sent).toEqual([]);
  });

  it("drops the original client's late snapshot", () => {
    const { storage, room, relay, clock } = setup({ snapshotAfter: 2, snapshotTimeoutMs: 1000 });
    const alice = room.join("alice");
    const bob = room.join("bob");
    relay.onMessage(alice, msg(MessageType.Update, 1));
    relay.onMessage(alice, msg(MessageType.Update, 2));
    clock.t = 1000;
    relay.onMessage(bob, msg(MessageType.Update, 3)); // request is now bob's
    const before = storage.readAll();

    relay.onMessage(alice, msg(MessageType.Snapshot, 9));

    expect(storage.readAll()).toEqual(before);
  });
});
