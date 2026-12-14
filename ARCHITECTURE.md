# Architecture

This document explains how Huddle's parts fit together. Read it first, then read the document for the part you're changing:

- [apps/web/ARCHITECTURE.md](apps/web/ARCHITECTURE.md): the UI, the data model, storage, and the sync client
- [apps/realtime/ARCHITECTURE.md](apps/realtime/ARCHITECTURE.md): the relay's protocol, limits, and cleanup

## Bird's-eye view

Each project is one Yjs document (`Y.Doc`), a conflict-free replicated data type (CRDT) that every participant holds a full copy of. The browser stores it in IndexedDB, so the app works without a network. To collaborate, browsers exchange encrypted document updates through a relay.

```text
 Browser A                              Browser B
┌───────────────────┐                  ┌───────────────────┐
│ React UI          │                  │ React UI          │
│   ↕ hooks         │                  │   ↕ hooks         │
│ Y.Doc ── IndexedDB│                  │ Y.Doc ── IndexedDB│
│   ↕ sync provider │                  │   ↕ sync provider │
└────────┬──────────┘                  └─────────┬─────────┘
         │ encrypted bytes (WebSocket)           │
         └──────────►  Durable Object  ◄─────────┘
                       (one per room:
                        log and fan-out,
                        never sees plaintext)
```

## Parts

| Part     | Folder                | Job                                                                             |
| -------- | --------------------- | ------------------------------------------------------------------------------- |
| Web app  | `apps/web`            | The UI, the document logic, and local storage. Works with no network.          |
| Sync     | `apps/web/lib/sync`   | Encrypts and sends document updates and presence, and applies everyone else's. |
| Relay    | `apps/realtime`       | Stores and forwards encrypted messages for each room. Can't read them.         |

## Principles

A change that breaks one of these needs a strong reason and an update to this document.

- **Local first.** The copy on the device is the source of truth. No feature waits on the network before it reads or writes a project.
- **One copy in the app.** Components read the document through hooks and write through `lib/doc/`. Never copy the document into React state.
- **Every write is safe to merge.** Use `nanoid` IDs, fractional index keys, and one transaction per change.
- **Sharing is opt-in.** No socket opens until the user starts or joins a session.
- **The relay stays blind and simple.** It routes and stores encrypted bytes. It doesn't import Yjs and has no idea what a card is.

## A live session

1. **Start.** The browser generates a 256-bit AES-GCM key. The room ID is a SHA-256 hash of the key, and the invite link is `/projects/<id>#<key>`.
2. **Connect.** The provider opens a WebSocket to `/rooms/<room-id>`. The relay checks the `Origin` header, replays the room's log, and sends `SyncDone`.
3. **Edit.** Each Yjs update is compressed, encrypted, and sent with a one-byte type prefix. The relay appends it to the log and forwards it to everyone else.
4. **Compact.** When the log grows long, the relay asks one client for a snapshot of the whole document and replaces the log with it.
5. **Leave and rejoin.** Stop session closes only this browser's socket. Edits made while disconnected stay in IndexedDB. On every connect, the provider uploads its whole document, so those edits merge in when the browser rejoins.
6. **Expire.** About 15 minutes after the last person leaves, the relay deletes the room. The link still works: the next person to join refills the room from their copy.

## Security model

- **The relay sees** the room ID, the size and timing of messages, and the number of connections.
- **The relay never sees** the key, the project ID, card contents, or names. Presence is encrypted too.
- **The link is the permission.** Anyone with it can read and edit. There are no accounts or roles.
- **Reset link** creates a new key, which also means a new room, so old links reach nothing.
- **The relay limits abuse** by origin, room size, message size, and message rate. See the [relay document](apps/realtime/ARCHITECTURE.md#limits).