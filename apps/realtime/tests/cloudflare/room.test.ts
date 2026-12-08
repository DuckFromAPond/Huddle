import { env, exports } from "cloudflare:workers";
import { runDurableObjectAlarm } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { ROOM_LIMITS } from "@/src/room";

const SYNC_DONE = [3];

const ORIGIN = "http://localhost:3000";

async function connect(room: string, origin: string = ORIGIN) {
  const res = await exports.default.fetch(`http://relay/rooms/${room}`, {
    headers: { Upgrade: "websocket", Origin: origin },
  });
  const ws = res.webSocket!;
  ws.binaryType = "arraybuffer";
  ws.accept();
  const received: number[][] = [];
  ws.addEventListener("message", (e) => {
    received.push([...new Uint8Array(e.data as ArrayBuffer)]);
  });
  return { ws, received };
}

function closeCode(ws: WebSocket): Promise<number> {
  return new Promise((resolve) => ws.addEventListener("close", (e) => resolve(e.code)));
}
/** Retry until `check` passes (messages arrive asynchronously). */
async function eventually(check: () => void) {
  for (let i = 0; i < 50; i++) {
    try {
      return check();
    } catch {
      await new Promise((r) => setTimeout(r, 10));
    }
  }
  check();
}

describe("Room", () => {
  it("sends SyncDone to a new client", async () => {
    const a = await connect("r-sync");
    await eventually(() => expect(a.received).toEqual([SYNC_DONE]));
  });

  it("forwards an update to the other client, not the sender", async () => {
    const a = await connect("r-forward");
    const b = await connect("r-forward");
    a.ws.send(new Uint8Array([0, 1, 2]));
    await eventually(() => expect(b.received).toEqual([SYNC_DONE, [0, 1, 2]]));
    expect(a.received).toEqual([SYNC_DONE]);
  });

  it("replays stored updates to a client who joins later", async () => {
    const a = await connect("r-replay");
    a.ws.send(new Uint8Array([0, 9]));
    await new Promise((r) => setTimeout(r, 50));
    const late = await connect("r-replay");
    await eventually(() => expect(late.received).toEqual([[0, 9], SYNC_DONE]));
  });

  it("deletes the room when the grace-period alarm fires with nobody connected", async () => {
    const room = "r-alarm";
    const a = await connect(room);
    a.ws.send(new Uint8Array([0, 5]));
    a.ws.close();
    await new Promise((r) => setTimeout(r, 50)); // let webSocketClose run and set the alarm

    const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
    expect(await runDurableObjectAlarm(stub)).toBe(true); // an alarm was scheduled, and ran

    const b = await connect(room);
    await eventually(() => expect(b.received).toEqual([SYNC_DONE])); // log is gone
  });
});

describe("Origin", () => {
  it("refuses an upgrade from an unlisted origin", async () => {
    const res = await exports.default.fetch("http://relay/rooms/r-origin", {
      headers: { Upgrade: "websocket", Origin: "https://evil.example" },
    });
    expect(res.status).toBe(403);
    expect(res.webSocket).toBeNull();
  });

  it("refuses an upgrade with no Origin header", async () => {
    const res = await exports.default.fetch("http://relay/rooms/r-origin", {
      headers: { Upgrade: "websocket" },
    });
    expect(res.status).toBe(403);
  });
});

describe("Room limits", () => {
  it("closes the connection past maxConnections with 1013", async () => {
    const room = "r-full";
    for (let i = 0; i < ROOM_LIMITS.maxConnections; i++) await connect(room);

    const extra = await connect(room);
    expect(await closeCode(extra.ws)).toBe(1013);
  });
});

describe("Room cleanup", () => {
  it("still stores and relays updates after the alarm wiped the room", async () => {
    const room = "r-alarm-reuse";
    const a = await connect(room);
    a.ws.send(new Uint8Array([0, 5]));
    a.ws.close();
    await new Promise((r) => setTimeout(r, 50));

    const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
    expect(await runDurableObjectAlarm(stub)).toBe(true);

    // same Durable Object instance: this is where the dropped tables would throw
    const b = await connect(room);
    b.ws.send(new Uint8Array([0, 7]));
    await new Promise((r) => setTimeout(r, 50));

    const c = await connect(room);
    await eventually(() => expect(c.received).toEqual([[0, 7], SYNC_DONE]));
  });
});
