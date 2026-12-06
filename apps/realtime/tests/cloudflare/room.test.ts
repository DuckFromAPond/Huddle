import { env, exports } from "cloudflare:workers";
import { runDurableObjectAlarm } from "cloudflare:test";
import { describe, expect, it } from "vitest";

const SYNC_DONE = [3];

async function toBytes(data: unknown): Promise<number[]> {
  if (data instanceof Blob) {
    return [...new Uint8Array(await data.arrayBuffer())];
  }
  if (data instanceof ArrayBuffer) {
    return [...new Uint8Array(data)];
  }
  throw new Error(`unexpected message data: ${Object.prototype.toString.call(data)}`);
}

async function connect(room: string) {
  const res = await exports.default.fetch(`http://relay/rooms/${room}`, {
    headers: { Upgrade: "websocket" },
  });

  const ws = res.webSocket!;
  ws.accept();
  const received: number[][] = [];
  let next = 0;
  ws.addEventListener("message", (e) => {
    const i = next++; // reserve message slot, so order is kept even if conversions finish out of order
    void toBytes(e.data).then((b) => {
      received[i] = b;
    });
  });
  return { ws, received };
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
