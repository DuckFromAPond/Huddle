import { DurableObjStorage } from "@/src/adapters/cloudflare/durableObj-storage";
import { createRelay, type Relay } from "@/src/core/relay";
import { DurableObject } from "cloudflare:workers";
import {
  DurableObjectBroadcaster,
  toConnection,
} from "@/src/adapters/cloudflare/durableObj-broadcaster";

const GRACE_MS = 15 * 60 * 1000;

export class Room extends DurableObject<Env> {
  private relay: Relay;

  constructor(
    ctx: DurableObjectState,
    env: Env,
    private storage: DurableObjStorage,
  ) {
    super(ctx, env);
    this.storage = new DurableObjStorage(ctx.storage);
    this.relay = createRelay({
      storage: new DurableObjStorage(ctx.storage),
      broadcast: new DurableObjectBroadcaster(ctx),
      limits: { maxMessageBytes: 512 * 1024, snapshotAfter: 200 },
    });
  }

  async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: crypto.randomUUID() });

    await this.ctx.storage.deleteAlarm(); // someone is here so cancel any pending deletion

    this.relay.onConnect(toConnection(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message === "string") return; // protocol is binary only
    this.relay.onMessage(toConnection(ws), new Uint8Array(message));
  }

  async webSocketClose(ws: WebSocket) {
    ws.close();
    const empty = this.relay.onClose(toConnection(ws));
    if (empty) {
      await this.ctx.storage.setAlarm(Date.now() + GRACE_MS);
    }
  }

  async alarm() {
    if (this.ctx.getWebSockets().length === 0) {
      this.storage.deleteAll();
    }
  }
}
