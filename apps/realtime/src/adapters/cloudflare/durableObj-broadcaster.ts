import type { Broadcaster, Connection } from "@/src/core/types";

/** Wraps a hibernatable WebSocket as a Connection, so the id survives hibernation through the attachment */
export function toConnection(ws: WebSocket): Connection {
  const { id } = ws.deserializeAttachment() as { id: string };

  return { id, send: (bytes) => ws.send(bytes), close: (code, reason) => ws.close(code, reason) };
}

export class DurableObjectBroadcaster implements Broadcaster {
  constructor(private ctx: DurableObjectState) {}

  private open() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  toOthers(sender: Connection, bytes: Uint8Array): void {
    for (const ws of this.open()) {
      if (toConnection(ws).id !== sender.id) {
        ws.send(bytes);
      }
    }
  }

  count() {
    return this.open().length;
  }
}
