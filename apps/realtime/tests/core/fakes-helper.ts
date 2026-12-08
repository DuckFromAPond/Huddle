import type { Broadcaster, Connection, Storage } from "@/src/core/types";
import type { MessageType } from "@/src/core/protocol";

/** Build a message: type byte followed by payload bytes. */
export function msg(type: MessageType, ...payload: number[]): Uint8Array {
  return new Uint8Array([type, ...payload]);
}

/** Storage that keeps the room's log in memory. */
export class MemoryStorage implements Storage {
  snapshot: Uint8Array | null = null;
  updates: Uint8Array[] = [];

  append(update: Uint8Array): void {
    this.updates.push(update);
  }

  readAll(): Uint8Array[] {
    return this.snapshot ? [this.snapshot, ...this.updates] : [...this.updates];
  }

  replaceWithSnapshot(snapshot: Uint8Array, upTo: number): void {
    this.snapshot = snapshot;
    this.updates = this.updates.slice(upTo);
  }

  count(): number {
    return this.updates.length;
  }

  deleteAll(): void {
    this.snapshot = null;
    this.updates = [];
  }
}

/** A client connection that records what it was sent instead of sending it. */
export class FakeConnect implements Connection {
  id: string;
  sent: Uint8Array[] = [];
  closed: { code: number; reason: string } | null = null;

  constructor(id: string) {
    this.id = id;
  }

  send(bytes: Uint8Array): void {
    this.sent.push(bytes);
  }

  close(code: number, reason: string): void {
    this.closed = { code, reason };
  }
}

/** The room's connected clients. Also acts as the Broadcaster. */
export class FakeRoom implements Broadcaster {
  conns: FakeConnect[] = [];

  join(id: string): FakeConnect {
    const connection = new FakeConnect(id);
    this.conns.push(connection);
    return connection;
  }

  leave(connection: FakeConnect): void {
    this.conns = this.conns.filter((c) => c !== connection);
  }

  toOthers(sender: Connection, bytes: Uint8Array): void {
    // for user that is not the sender, pass data along
    for (const connection of this.conns) {
      if (connection !== sender) {
        connection.send(bytes);
      }
    }
  }

  count(): number {
    return this.conns.length;
  }
}
