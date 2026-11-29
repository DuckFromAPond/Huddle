# Architecture

This document explains how Huddle stores, merges, and displays data. Read it before you change the data model, the storage code, or drag and drop.

## Design rules

These rules keep the goals in the [README](README.md#goals). Changes that break one need a strong reason and an update to this document.

- **Never require a server.** Every feature must work offline. Code must not wait on a network request before it reads or writes a project.
- **Never copy the document into React state.** Components read the document through hooks and write through the functions in `lib/doc/`. A second copy goes stale when another tab or device edits the project.
- **Make every write safe to merge.** Use `nanoid` IDs, fractional index keys, and one transaction per change, and never rewrite data that another device might be editing at the same moment.

## Bird's-eye view

Each project is one Yjs document (`Y.Doc`), a conflict-free replicated data type (CRDT) that every participant holds a full copy of. The browser stores it in IndexedDB, so the app works without a network.

> **Planned:** to collaborate, clients exchange document updates through a relay: one Cloudflare Durable Object per project, which stores and forwards encrypted messages without being able to read them. The relay isn't built yet. Today, each project lives on one device.

```text
 Browser A                              Browser B
┌───────────────────┐                  ┌───────────────────┐
│ React UI          │                  │ React UI          │
│   ↕ hooks         │                  │   ↕ hooks         │
│ Y.Doc ── IndexedDB│                  │ Y.Doc ── IndexedDB│
│   ↕ sync provider │  (planned)       │   ↕ sync provider │
└────────┬──────────┘                  └─────────┬─────────┘
         │ encrypted bytes (WebSocket)           │
         └──────────►  Durable Object  ◄─────────┘
                       (planned; one per project:
                        log + fan-out,
                        never sees plaintext)
```

The relay is optional. A project that's never shared never touches the network.

## Principles

These principles keep the goals in the [README](README.md#goals). A change that breaks one needs a strong reason and an update to this document.

- **Local first.** The copy on the device is the source of truth for the user. The network only exchanges changes, and no feature may wait on it before it reads or writes a project.
- **One copy in the app.** Components read the document through hooks and write through the functions in `lib/doc/`. Never copy the document into React state: a second copy goes stale when another tab or device edits the project.
- **Every write is safe to merge.** Use `nanoid` IDs, fractional index keys, and one transaction per change.
- **The server stays simple on purpose.** It routes and stores encrypted messages. It doesn't import Yjs and has no idea what a card is.
- **Sharing is opt-in.** No socket opens until the user starts or joins a session.
- **The project ID is the room ID.**

## Code map

Each layer only calls the layers under it: components use hooks, hooks use `lib/`, and `lib/schema.ts` imports from nothing else in the app.

```text
apps/web/
  proxy.ts          host split: app.localhost serves the app; other hosts redirect to it
                    (the landing page on the main host is turned off for now)
  app/              routes (App Router); route groups (landing), (dashboard), (board);
                    error.tsx and not-found.tsx
  components/       UI, grouped by where it appears: layout/, settings/, project/, board/, ui/
  hooks/            the bridge between external state and React (useSyncExternalStore)
  context/          the open project, shared with everything under a board
  lib/
    doc/            pure Yjs logic: cards, columns, project meta, activity, text diffing
    storage/        browser only: open, create, import, and delete projects (IndexedDB),
                    the dashboard index (localStorage), persistent storage
    schema.ts       types, limits, and defaults shared by everything above
    identity.ts, preferences.ts, theme.ts, routes.ts
  tests/            unit tests (Node.js) and browser tests (*.browser.test.ts, Chromium)

apps/realtime/      planned: the sync relay (Cloudflare Worker and Durable Objects);
                    only the package setup exists so far
```

## Layers

Each layer only calls the layer under it.

| Layer          | Folder          | Responsibility                                                                                                               |
| -------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Pages          | `app/`          | Routing, loading states, and error pages.                                                                                    |
| Components     | `components/`   | Rendering and user input. Components don't read or write Yjs types directly.                                                 |
| Hooks          | `hooks/`        | Live, read-only snapshots of the document for React.                                                                         |
| Document logic | `lib/doc/`      | Pure functions that read and write a `Y.Doc`. They have no React and no browser APIs, so unit tests can run them in Node.js. |
| Storage        | `lib/storage/`  | IndexedDB, the localStorage project index, and opening and closing projects. Browser only.                                   |
| Shared types   | `lib/schema.ts` | Types, limits, labels, and default values. It imports nothing from the other layers.                                         |

## Data model

Each project is one `Y.Doc` with these top-level shared types:

| Key        | Type    | Contents                                                       |
| ---------- | ------- | -------------------------------------------------------------- |
| `meta`     | `Y.Map` | The project title, and `schemaVersion` for older app versions. |
| `versions` | `Y.Map` | Every schema version that has written to the document.         |
| `cards`    | `Y.Map` | Each card's ID mapped to a nested `Y.Map`.                     |

Each card map holds:

| Field         | Type      | Notes                                                               |
| ------------- | --------- | ------------------------------------------------------------------- |
| `title`       | string    | At most 80 characters.                                              |
| `description` | `Y.Text`  | Merges edits character by character.                                |
| `status`      | string    | The ID of the card's column.                                        |
| `priority`    | string    | One of `none`, `low`, `medium`, `high`, or `urgent`.                |
| `order`       | string    | A fractional index key that sets the card's position in its column. |
| `activity`    | `Y.Array` | The card's event log.                                               |

The card ID is the key in `cards`, not a field inside the card.

### How concurrent edits merge

Yjs is a conflict-free replicated data type (CRDT) library: it merges edits from different devices without a server deciding who wins.

- **Plain values**, such as a title or a status, use last writer wins. If two people change the same field, one value survives on every device.
- **Text** in `Y.Text` merges character by character, so two people can type in one description.
- **Top-level types** always merge. Nested types that two devices create at the same moment can overwrite each other, so create nested types together with their parent, in one transaction.
- **IDs** come from `nanoid`, so two offline devices never create the same ID.

### Card order

Each card's `order` is a fractional index key from the `fractional-indexing` package. Moving a card writes one new key between its new neighbors, and no other card changes.

- Compare keys with `<`, never with `localeCompare`. The keys depend on byte order, and `localeCompare` sorts by language rules.
- Two devices can create the same key. Cards with equal keys sort by card ID, so every device shows the same order.
- `orderForIndex` skips keys that aren't valid, so bad data from another device can't break a drop.

### Columns

Today, every project has the same three columns, defined as `DEFAULT_COLUMNS` in `lib/schema.ts`. Code reads columns only through `lib/doc/columns.ts`: `getColumns`, `isColumn`, and `columnName`.

This boundary is ready for columns that users can edit. That change moves the column list into the document and doesn't change any card, because the default column IDs (`todo`, `in-progress`, and `done`) are already the values that cards store. Don't change those IDs.

A card whose status doesn't match any column appears in the first column, so it never disappears from the board.

### Activity log

Each card keeps a log of events: created, status changed, priority changed, renamed, imported, and commented. `getActivity` returns the events newest first.

The log keeps the last 100 events that aren't comments. Comments are never trimmed. Each device trims only when it writes, so after a sync a log can briefly hold more than 100 events.

## Storage

### Projects in IndexedDB

`lib/storage/projects.ts` is the only code that opens a project. Each project is stored by `y-indexeddb` in a database named `huddle-project-<id>`.

- `openProject` waits for the stored data to load before it returns, so the board never shows a partly loaded project.
- `existedLocally` reports whether the project was already on this device. An unknown ID opens an empty document.
- `close` releases the database and the document. Call it every time you open a project. `useOpenProject` does this for the UI.
- `requestPersistentStorage` asks the browser not to evict your data when storage runs low.

### Project index in localStorage

The dashboard can't open every project's database to draw a list, so `lib/storage/project-index.ts` keeps a small summary of each project in localStorage under `huddle:projects`. A summary holds the title, card counts, and timestamps.

The index is a cache. The document is always the source of truth.

- An open project updates its summary 300 milliseconds after the last edit.
- If the index loses a project's summary, opening that project rebuilds it.
- Components read the index through `useSyncExternalStore`, so every open tab stays current.

### Schema versions

Older app versions must never edit a document that a newer version has changed, because they would misread new fields.

- Every version that writes to a document adds its number as a key in `versions`. Keys from different versions merge instead of overwriting each other.
- The document's version is the highest key.
- Opening an older document records the current version (`upgradeSchema`).
- Opening a newer document sets `tooNew`. The board then shows a banner and `useCanEdit` returns `false`, so the board is read-only.

When a change would make an older version misread a document, increase `SCHEMA_VERSION` and add the upgrade step to `upgradeSchema`.

### Identity

Each device has an author: a stable ID, a display name, and a color, stored in localStorage. Every activity event records its author. The ID stays the same when the name changes, so events from one person always match.

## Routing

The app uses the Next.js App Router with three route groups:

| Route            | Group         | Page                                  |
| ---------------- | ------------- | ------------------------------------- |
| `/projects`      | `(dashboard)` | The project list.                     |
| `/projects/<id>` | `(board)`     | The board for one project.            |
| `/welcome`       | `(landing)`   | The landing page. Turned off for now. |

- The project ID in the URL is the full ID, and it doubles as the future room ID for sync.
- An open card lives in the URL as `?card=<id>`, so you can share a link to a card, and the browser's Back button closes it.
- `proxy.ts` sends the app and the landing page to separate hosts. It must stay in the app's root folder, not in `app/`.
- `app/error.tsx` catches errors that nothing else handles. `app/not-found.tsx` handles unknown routes.

## React integration

### Reading the document

Hooks expose the document to React through `useSyncExternalStore`. Each hook subscribes to one shared type and returns a snapshot.

A snapshot must be the same object until the data changes. Otherwise React renders again forever. Hooks keep this rule in one of two ways:

- **Strings** compare by value, so `useYText` and `useProjectTitle` need no cache.
- **Arrays** are cached and rebuilt only after a change. `useCards` and `useCardActivity` invalidate their cache when they subscribe too, so they catch changes made between rendering and subscribing.

### The open project

The board page calls `useOpenProject(id)` and wraps the board in `ProjectProvider`. Components under it call `useProject()` to get the document, and `useCanEdit()` to know whether they may write to it.

## Drag and drop

Drag and drop uses `dnd-kit`.

- **React owns the page during a drag.** On each move, the board computes a preview of the new column layout and renders it, then calls `event.preventDefault()` so that `dnd-kit` doesn't also move the elements. If two systems move the same elements, React's record of the page goes stale and rendering fails.
- **The document changes once,** on drop, through `dropCard`. `dropCard` writes nothing when the card didn't move, and it skips order keys that aren't valid.
- **A click still opens a card.** A mouse drag starts after the pointer moves 5 pixels, and a touch drag starts after a 250-millisecond press, so swiping still scrolls the board.
- **Keyboard:** Space picks up and drops a card, the arrow keys move it, and Escape cancels. Enter opens the card.
- **Without dragging:** each card's menu has **Move up**, **Move down**, and **Move to**. This meets Web Content Accessibility Guidelines (WCAG) 2.5.7, which requires a way to move items without dragging.
- **Announcements:** screen readers hear the card title and the column name. Each sortable card and each column passes its title and name to `dnd-kit` in `data`.

## Editing text

The card description is a plain `<textarea>`. On each change, `applyTextDiff` compares what the text area showed with its new value and applies only that difference to the `Y.Text`.

- The comparison uses the value the text area showed, not the current `Y.Text`. An edit from another device that arrives before React renders again is therefore kept, not reverted.
- The function never splits an emoji, because a lone half of one turns into a replacement character on other devices.
- Known limit: the cursor can jump when another device edits the same description.

## Import and export

- Export writes the project title and its cards to a JSON file.
- Import validates the whole file before it writes anything, so a bad file creates nothing.
- Import always creates a new project with a new ID, and it never writes into an existing one.
- Import accepts at most 5,000 cards and generates new order keys, so bad keys in a file can't break a board.

## Testing

The tests are in `tests/`. They cover the document logic: cards, ordering, merges, activity, import, schema versions, the project index, and identity.

`tests/helpers.ts` provides two authors, `ada` and `kim`, and helpers that simulate devices:

- `fork` copies a document, like a second device that loaded the project.
- `sync` exchanges updates between two documents, like a network.

To test a merge, fork a document, make different edits on each copy, sync them, and compare the results.

## Add a field to cards

1. Add the field and its type to `Card` in `lib/schema.ts`.
2. Read it in `readCard` in `lib/doc/cards.ts`, with a safe default for cards that don't have it.
3. Write it in the functions that create or change cards, and log an activity event if users should see the change.
4. Add it to `exportProject` and validate it in `parseImport`.
5. Write tests for the default value, a merge, and an import.
6. If an older app version would misread the field, increase `SCHEMA_VERSION`.
