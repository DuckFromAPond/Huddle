# Web app architecture

This document explains how the Huddle web app stores, merges, and displays data. Read it before you change the data model, the storage code, or drag and drop. For an overview of Huddle and the principles every app follows, read the [root architecture document](../../ARCHITECTURE.md).

## Code map

Each layer calls only the layers under it: `app/` and `components/` use hooks and context, hooks use `lib/`, and `lib/schema.ts` imports nothing else from the app.

```text
app/                  routes: (landing), (dashboard), (board), plus error and not-found pages
components/           UI, grouped by where it appears: layout/, settings/, project/, board/, ui/
context/              the open project and the live session, for everything under a board
hooks/                connect outside state to React with useSyncExternalStore

lib/
  doc/                pure Yjs logic: cards, columns, project meta, activity, text diffs
  sync/               live sessions: provider, encryption, invite links, presence
  storage/            browser only: projects in IndexedDB, the dashboard index in localStorage
  schema.ts           types, limits, and defaults; imports nothing else from the app
  identity.ts         this device's author: ID, name, and color
  preferences.ts      board settings for this device, such as compact cards
  theme.ts            switches the theme with a cross-fade
  routes.ts           builds app paths; use projectPath instead of writing "/projects/…"

proxy.ts              adds the Content Security Policy to every page
tests/                unit tests in Node.js; *.browser.test.ts in Chromium
```

## Design rules

These rules keep the [principles](../../ARCHITECTURE.md#principles) true in the web app. Check a change against them before you open a pull request. A change that breaks one needs a strong reason and an update to this document.

### Reading and writing the document

- **Components never touch Yjs types directly.** They read through hooks and write through the functions in `lib/doc/`.
- **Never copy the document into React state.** A second copy goes stale when another tab or device edits the project.
- **One transaction per user action.** A move, a rename, or an import is one `doc.transact` call, so other devices receive it as one change and an undo reverts it as one step.
- **Write nothing when nothing changed.** Functions such as `setTitle` and `dropCard` return early when the value is the same, so they don't add empty activity events or send updates that change nothing.

### Data

- **Store IDs, never names.** A card stores its column's ID and an event stores its author's ID, so renaming a column or a person changes one value and nothing else.
- **Never give meaning to a specific ID.** Compare IDs with each other (`column.id === card.status`), never with a fixed value (`card.status === "done"`). Read columns only through `lib/doc/columns.ts`.
- **Never trust what you read from the document.** Another device or an older version may have written anything. Readers check every value and fall back to a safe default, as `readCard` does.
- **Never change a stored format in place.** Don't rename a field or change the default column IDs. When an older app version would misread a change, increase `SCHEMA_VERSION` and add an upgrade step.
- **Create positions with `orderForIndex`, and compare them with `<`.** Never write order keys by hand.

### React

- **Keep snapshots stable.** A hook passed to `useSyncExternalStore` returns the same object until the data changes. Cache arrays and objects, and return strings directly.
- **Close every project you open.** Only `useOpenProject` opens projects for the UI, and it closes them when the page changes or unmounts.
- **Keep browser APIs out of `lib/doc/`.** IndexedDB, localStorage, and `window` belong in `lib/storage/` and in effects, so the document logic runs in Node.js tests.

### Interaction

- **Every drag has a way to do the same thing without dragging.** Add the action to the card menu, and make it work with the keyboard and a screen reader.

### Testing

- **Write the test first.** Any change to `lib/doc/` comes with a unit test, and any change to how data merges comes with a merge test that uses `fork` and `sync`.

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

## Live sessions

The code in `lib/sync/` connects an open `Y.Doc` to a relay room. `SyncProvider` in `context/sync-context.tsx` starts and stops it for the UI.

### Provider

`createSyncProvider` sends local updates, applies remote ones, and reconnects when the connection drops.

- On every connect, the provider uploads its whole document instead of a queue of missed edits. Yjs skips what the room already has, so edits made offline or after Stop session merge in, and a room the relay deleted fills up again.
- Every message is one type byte followed by a payload. The type byte travels in the clear, so the relay can route the message. The payload is encrypted.
- Messages leave in the order they were made, even though encryption is asynchronous.
- Updates from the relay carry a `remote` origin, so the provider never sends them back.
- Reconnects back off from 1 to 30 seconds, and retry right away when the browser comes back online.
- If the relay closes the connection because the project is too big, the status becomes `too-large` and the provider stops retrying.

### Encryption

The codec is `compressed(aesCodec(key))`: deflate first, then AES-GCM with a fresh 12-byte nonce for each message. Compression must come before encryption, because encrypted bytes don't compress.

- Decoding refuses output larger than 16 MiB, so a small message can't expand into gigabytes.
- A message made with another key fails to decrypt and is dropped.

### Invite links

`lib/sync/session.ts` keeps the key and the session state.

| Storage                                       | Holds                                    | Why                                           |
| --------------------------------------------- | ---------------------------------------- | --------------------------------------------- |
| The `#fragment`                               | The key, while the session is open       | The browser never sends it to a server.       |
| localStorage, `huddle:share-key:<id>`         | The key                                  | Sharing again reuses the same link.           |
| sessionStorage, `huddle:in-session:<id>`      | Whether this tab is in the session       | A refresh rejoins. A new tab doesn't.         |

### Presence

Presence uses the y-protocols `Awareness` type. Each client shares `{ user, card }`: its name and color, and the ID of the card it has open.

- Presence is never stored. The relay forwards it and forgets it.
- Peers drop anyone they haven't heard from in 30 seconds. To stay listed in a background tab, the provider re-sends its presence every 10 seconds from `heartbeat.worker.ts`, because browsers throttle timers in background tabs but not in workers.
- `useAway` clears `card` after 5 minutes without input, or 30 seconds with the tab hidden. The person stays in the session. Only the "viewing" signal stops.

## Routing

The app uses the Next.js App Router with three route groups:

| Route            | Group         | Page                                                              |
| ---------------- | ------------- | ----------------------------------------------------------------- |
| `/`              | —             | The landing page. Redirects to `/projects` while it's turned off. |
| `/projects`      | `(dashboard)` | The project list.                                                 |
| `/projects/<id>` | `(board)`     | The board for one project.                                        |
| `/welcome`       | `(landing)`   | The landing page's route. `proxy.ts` serves it at `/`.            |
- The project ID in the URL is the full ID.
- The whole app runs on one address. Projects live in IndexedDB, which belongs to one exact address, so moving the app to another address leaves every user's projects behind. Only export and import carry them over.
- An open card lives in the URL as `?card=<id>`, so you can share a link to a card, and the browser's Back button closes it. `useCardParam` writes it with `history.pushState`, so a card opens without a page navigation and a live session's `#key` stays in the URL. Switching from one open card to another replaces the history entry, so Back closes the window instead of stepping through cards.
- The card opens in a floating window. It isn't modal: the board stays usable behind it, and Escape closes it only when focus is inside it.
- `proxy.ts` must stay in the app's root folder, not in `app/`.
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

`tests/doc/provider.test.ts` drives the provider with a fake socket and a fake heartbeat, so it runs in Node.js. `tests/e2e/` holds Playwright tests: accessibility checks in both themes, and a two-browser sync test that needs the relay running.

## Add a field to cards

1. Add the field and its type to `Card` in `lib/schema.ts`.
2. Read it in `readCard` in `lib/doc/cards.ts`, with a safe default for cards that don't have it.
3. Write it in the functions that create or change cards, and log an activity event if users should see the change.
4. Add it to `exportProject` and validate it in `parseImport`.
5. Write tests for the default value, a merge, and an import.
6. If an older app version would misread the field, increase `SCHEMA_VERSION`.
