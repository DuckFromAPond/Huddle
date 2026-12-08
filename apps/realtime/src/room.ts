import { DurableObject } from "cloudflare:workers";
import { DurableObjStorage } from "@/src/adapters/cloudflare/durableObj-storage";
import {
  DurableObjectBroadcaster,
  toConnection,
} from "@/src/adapters/cloudflare/durableObj-broadcaster";
import { createRelay, type Relay } from "@/src/core/relay";
import { CloseCode } from "@/src/core/protocol";
import type { Limits } from "@/src/core/types";

const GRACE_MS = 15 * 60 * 1000;

export const ROOM_LIMITS: Limits = {
  maxMessageBytes: 512 * 1024,
  maxSnapshotBytes: 1000 * 1024, // Workers cap one WebSocket message at about 1 MiB
  snapshotAfter: 200,
  snapshotTimeoutMs: 30_000,
  maxConnections: 50,
  maxMessagesPerWindow: 100,
  windowMs: 1000,
  maxLogEntries: 2000,
};

export class Room extends DurableObject<Env> {
  private relay: Relay;
  private storage: DurableObjStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.storage = new DurableObjStorage(ctx.storage);
    this.relay = createRelay({
      storage: this.storage,
      broadcast: new DurableObjectBroadcaster(ctx),
      limits: ROOM_LIMITS,
      now: Date.now,
    });
  }

  async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: crypto.randomUUID() });

    const connection = toConnection(server);
    if (!this.relay.onConnect(connection)) {
      connection.close(CloseCode.TryLater, "Room is full");
      return new Response(null, { status: 101, webSocket: client });
    }

    await this.ctx.storage.deleteAlarm(); // someone is here so cancel any pending deletion
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message === "string") return; // protocol is binary only
    this.relay.onMessage(toConnection(ws), new Uint8Array(message));
  }

  async webSocketClose(ws: WebSocket) {
    await this.leave(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.leave(ws);
  }

  async alarm() {
    if (this.ctx.getWebSockets().length === 0) {
      this.storage.deleteAll();
    }
  }

  private async leave(ws: WebSocket) {
    try {
      ws.close();
    } catch {
      // already closed
    }
    if (this.relay.onClose(toConnection(ws))) {
      await this.ctx.storage.setAlarm(Date.now() + GRACE_MS);
    }
  }
}
