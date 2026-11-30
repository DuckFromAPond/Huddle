import { describe, expect, it } from "vitest";
import { createRelay } from "@/src/core/relay";
import { MessageType } from "@/src/core/protocol";
import { FakeRoom, MemoryStorage, msg } from "@/tests/fakes-helper";

function setup() {
  const storage = new MemoryStorage();
  const room = new FakeRoom();
  const relay = createRelay({
    storage,
    broadcast: room,
    limits: { maxMessageBytes: 1024, snapshotAfter: 200 },
  });
  return { storage, room, relay };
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

  it("drops a message over maxMessageBytes", () => {
    const tooBig = new Uint8Array(1025); // limit in setup() is 1024
    tooBig[0] = MessageType.Update;
    expectDropped(tooBig);
  });
});
