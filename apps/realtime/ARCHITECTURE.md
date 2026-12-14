# Relay architecture

The relay stores and forwards encrypted messages for live sessions. It runs on Cloudflare Workers, with one Durable Object for each room. For the steps of a live session and what the relay can and can't see, read the [root architecture document](../../ARCHITECTURE.md#a-live-session).

## Design rules

- **Never read a payload.** The relay reads only the first byte of each message, which is the message type. Everything after it is ciphertext.
- **Keep the logic portable.** `src/core/` has no Cloudflare imports. Adapters connect it to a platform, so tests run it with fakes.
- **Close with a reason.** When the relay rejects a message, it closes the socket with a code, so the client doesn't think the message arrived.

## Durable Objects

A Durable Object is a single instance of a class that Cloudflare runs in one place, with its own storage. `idFromName(<room-id>)` always returns the same object, so every client in a room connects to the same instance.

The relay depends on three of its properties:

- **One request at a time.** The object handles events in order, so every client sees updates in the same order without locks.
- **Its own storage.** The log lives in the object's SQLite storage, so it survives restarts and needs no database.
- **Hibernation.** `room.ts` accepts sockets with `ctx.acceptWebSocket`, so Cloudflare can evict an idle room from memory while its sockets stay open. When a message arrives, the constructor runs again and rebuilds the relay. Keep anything that must survive in storage or in a socket's attachment, not only in a field.

Alarms handle cleanup. See [Cleanup](#cleanup).

## Code map

```text
src/
  index.ts          Worker entry: matches /rooms/<id>, checks the WebSocket upgrade and Origin
  room.ts           the Room Durable Object: accepts sockets, sets limits, deletes idle rooms
  core/
    relay.ts        the protocol: replay, fan-out, snapshots, rate and size limits
    protocol.ts     message types and close codes
    origin.ts       exact-match origin allowlist
    types.ts        Storage, Broadcaster, Connection, and Limits interfaces
  adapters/
    cloudflare/     Durable Object storage and broadcasting
    node/           SQLite storage, for local use and tests
tests/              core tests with fakes, plus Cloudflare tests
```

## Requests

1. The Worker accepts only `GET /rooms/<id>`, where the ID is 1 to 64 characters from `[A-Za-z0-9_-]`. Other paths return 404.
2. A request that isn't a WebSocket upgrade returns 426.
3. An `Origin` that isn't in `ALLOWED_ORIGINS` returns 403. The match is exact: no prefixes or wildcards.
4. The Worker forwards the request to the room's Durable Object, `idFromName(<id>)`.

## Protocol

Every message is binary: one type byte, then the payload. The relay ignores text messages.

| Type | Name              | Direction                | What the relay does                                          |
| ---- | ----------------- | ------------------------ | ------------------------------------------------------------ |
| 0    | `Update`          | client to relay          | Appends it to the log and forwards it to everyone else.      |
| 1    | `Awareness`       | client to relay          | Forwards it to everyone else. Never stores it.               |
| 2    | `Snapshot`        | client to relay          | Replaces the log, if this client was asked for a snapshot.   |
| 3    | `SyncDone`        | relay to client          | Sent after the log replay on connect.                        |
| 4    | `SnapshotRequest` | relay to one client      | Asks that client for its full state.                         |

## Storage

Each room keeps its log in two SQLite tables in its Durable Object storage. Both hold only ciphertext.

| Table      | Holds                                                               |
| ---------- | ------------------------------------------------------------------- |
| `updates`  | One row for each encrypted update, in arrival order (`seq`).        |
| `snapshot` | At most one row: an encrypted copy of the whole document.           |

A client that joins receives the snapshot, then every update in order, then `SyncDone`.

The relay never stores presence, keys, names, or project IDs. Each socket carries only a random connection ID.

### Snapshots

The log grows with every edit. After 200 entries, the relay asks the sender for a snapshot and records how many entries the snapshot covers. When the snapshot arrives, the relay replaces those entries and keeps any that arrived later. If no snapshot arrives within 30 seconds, the relay asks the next client that sends an update.

## Limits

Set in `ROOM_LIMITS` in `room.ts`.

| Limit                     | Value            | When exceeded                      |
| ------------------------- | ---------------- | ---------------------------------- |
| Connections in a room     | 50               | Closes with 1013, "Room is full".  |
| Message size              | 512 KiB          | Closes with 1009.                  |
| Snapshot size             | 1,000 KiB        | Closes with 1009.                  |
| Messages for each client  | 100 a second     | Closes with 1008.                  |
| Log entries               | 2,000            | Closes with 1013, "Room log is full". |

Snapshots stay under 1 MiB, the most Cloudflare Workers accept in one WebSocket message.

## Cleanup

When the last socket closes, the room sets an alarm for 15 minutes later. A new connection cancels it. When the alarm fires and the room is still empty, the room deletes all its data.

## Testing

`tests/core/` runs the relay with fake storage and a fake broadcaster in Node.js. `storage.contract.ts` is one suite that every storage adapter must pass. `tests/cloudflare/` runs the Durable Object in the Workers runtime.