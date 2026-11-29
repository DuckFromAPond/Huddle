# Huddle

Huddle is a local-first kanban app for small, short-lived groups, such as a class project, a hackathon team, or a weekend event. Though, it works equally well as a personal tracker.

<!-- TODO: screenshot or short GIF of the board: drag a card, open the detail panel -->

> **Status:** the board works fully offline on one device. Encrypted sharing is in progress. See the [roadmap](#roadmap).

## Why

Tools like Jira, Linear, and GitHub Projects are built for long-running teams. Before you can track three tasks with two friends, everyone needs an account, a workspace, and some configuration. Huddle skips all of that: open it and start a board.

- **Local first.** Every project is a document on your device. There's no sign-up and no waiting on a server, and a project that's never shared never touches the network.
- **Merges, not conflicts.** Each project is a [Yjs](https://yjs.dev) document, a conflict-free replicated data type (CRDT), so edits made offline or at the same moment merge automatically.
- **Private by design.** When sharing ships, every change is end-to-end encrypted. The key travels in the share link's `#fragment`, which browsers never send to a server, so the relay forwards data it can't read and only keeps it while a session is active.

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
6. A "changed while you were away" summary
7. Comments
8. Custom columns: add, rename and reorder

## Learn more

To learn how Huddle stores, merges, and displays data, read [ARCHITECTURE.md](ARCHITECTURE.md).
