# Huddle

Huddle is a local-first kanban app for short-lived collaborations, such as working on a class project, running a hackathon, or building a small product or feature. There's no account to create and nothing to set up, and your boards stay on your device, not on a server. It also works as a personal tracker.

<!-- TODO when sharing ships: add this sentence after "not on a server." in the paragraph above,
     then delete the Status note and change "When sharing ships" in the Why section to "When you share a project":
     "When you're ready to work together, share a board with a link. Every change is end-to-end encrypted, so the server relays it without being able to read it." -->

<!-- TODO: screenshot or short GIF of the board: drag a card, open the detail panel -->

> **Status:** the board works fully local on one device. Encrypted sharing is in progress. See the [roadmap](#roadmap).

## Why

Tools like Jira, Linear, and GitHub Projects are built for long-running teams. Before you can track three tasks with two friends, everyone needs an account, a workspace, and some configuration. Huddle puts the people using it first. Your boards stay on your device, and when you share one, it's end-to-end encrypted so no one else can read it, not the server and not an AI. There's nothing to sign up for.

- **Private.** Every project is a document on your device, not on a server. There's no sign-up, and a project that's never shared never touches the network.
- **Secure.** With no accounts, there are no passwords to leak and no central database to breach. When sharing ships, every change is end-to-end encrypted: the key travels in the share link's `#fragment`, which browsers never send to a server, so the relay forwards data it can't read and only keeps it while a session is active.
- **Accessible.** Everything works with a keyboard and a screen reader. You can move cards by dragging, with the keyboard, or from a menu, and screen readers announce each move. Text follows your device's text-size setting, and animations respect your reduced-motion setting.
- **Merges, not conflicts.** Each project is a [Yjs](https://yjs.dev) document, a conflict-free replicated data type (CRDT), so edits made locally/offline or at the same moment merge automatically.

## How sharing works

Sharing works like Excalidraw's live collaboration: start a session, send the link, and everyone edits the same board in real time. Changes are end-to-end encrypted, and the key lives in the link itself, so the server can't read your board.

A few things to know:

- **Anyone with the link can edit.** Only share it with people you trust.
- **Collaboration happens live.** The server deletes a session's data shortly after everyone leaves, so changes reach others only while you're both connected.
- **Stopping a session only disconnects you.** Your copy stays on your device, and everyone else keeps theirs.

## Features

**Working now**

- A dashboard of your projects, sorted by recent activity, with a progress preview for each one
- A kanban board with drag and drop by mouse, touch, or keyboard, plus screen reader announcements and a menu to move cards without dragging
- A detail panel for each card: title, column, priority, a live description, and activity history
- Search with `/`, on a board or on the dashboard
- View preferences: dot background, compact cards, and card tilt while dragging
- Import and export a project as JSON, and delete a project
- Light and dark themes, reduced-motion support, and a layout that works on phones
- Read-only mode when a newer version of Huddle has changed a project

**In progress**

- Encrypted real-time sharing through a Cloudflare Durable Object relay
- Presence: who's here, with their name and color

## Tech stack

| Area  | Choice                                                |
| ----- | ----------------------------------------------------- |
| App   | Next.js 16 (App Router), React 19, TypeScript         |
| UI    | Tailwind CSS 4, shadcn/ui on Base UI, Motion, dnd-kit |
| Data  | Yjs, with y-indexeddb for storage on the device       |
| Relay | Cloudflare Workers and Durable Objects, TypeScript    |
| Tests | Vitest, with Playwright for browser tests             |

## Get started

You need Node.js 20.9 or later and npm.

1. Install the dependencies:

   ```bash
   cd apps/web
   npm install
   ```

2. Start the development server:

   ```bash
   npm run dev
   ```

3. Open [http://app.localhost:3000](http://app.localhost:3000).

   Use the `app.` address. `proxy.ts` redirects other addresses to it. To use a different app address, set the `APP_ORIGIN` environment variable.

## Scripts

Run these commands from `apps/web`.

| Command             | What it does                               |
| ------------------- | ------------------------------------------ |
| `npm run dev`       | Starts the development server.             |
| `npm test`          | Runs the unit tests and the browser tests. |
| `npm run lint`      | Checks the code with ESLint.               |
| `npm run typecheck` | Checks the types without building.         |
| `npm run format`    | Formats every file with Prettier.          |
| `npm run build`     | Lints, then builds for production.         |
| `npm start`         | Serves the production build.               |

## Run the tests

Huddle has two test projects:

- **Unit tests** run in Node.js and cover the document logic and merge behavior.
- **Browser tests** run in Chromium through Playwright and cover IndexedDB, localStorage, identity, and preferences. Their file names end in `.browser.test.ts`.

The browser tests need Chromium. Install it once, then run every test:

```bash
npx playwright install chromium
npm test
```

## Your data

Huddle stores each project in your browser's IndexedDB and keeps a small index of your projects in localStorage. Today, no data leaves your device.

Clearing your browser's site data deletes your projects. To keep a copy, open a project, select the menu in the board's toolbar, and choose **Export**.

## Project structure

```text
apps/
  web/        the Next.js app
  realtime/   the encrypted relay; under construction
```

To learn how the pieces fit together, read [ARCHITECTURE.md](ARCHITECTURE.md). For the details of the web app, read [apps/web/ARCHITECTURE.md](apps/web/ARCHITECTURE.md).

## Roadmap

1. ~~Document model, storage on the device, and activity log~~
2. ~~Dashboard and board UI~~
3. Real-time sharing through a relay
4. End-to-end encryption: AES-GCM, with the key in the URL fragment
5. Presence and live cursors
6. More keyboard controls
7. A "changed while you were away" summary
8. Comments
9. Custom columns: add, rename and reorder
10. Test if possible to self-host

## Learn more

To learn how Huddle stores, merges, and displays data, read [ARCHITECTURE.md](ARCHITECTURE.md).
