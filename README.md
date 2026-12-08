# Huddle

Huddle is a local-first kanban app for short-lived collaborations: a class project, a hackathon, or a small feature. Share a board with a link and edit it together in real time.

<!-- TODO: screenshot or short GIF of the board: drag a card, open the detail panel -->

> **Status:** the board and live sharing work today. End-to-end encryption is in progress. See the [roadmap](#roadmap).

## Why 

Tools like Jira and Linear target long-running teams: before you can track three tasks with two friends, everyone needs an account and a workspace. Huddle skips all that. Your boards stay on your device, and shared boards are end-to-end encrypted, so not even the server can read them.

- **Private.** A project you never share never touches the network.
- **Secure.** No accounts means no passwords to leak. The encryption key travels in the link's `#fragment`, which browsers never send to a server.
- **Accessible.** Everything works with a keyboard and a screen reader, and Huddle respects your text-size and reduced-motion settings.
- **No conflicts.** Each project is a [Yjs](https://yjs.dev) document, so offline and simultaneous edits merge automatically.

## Sharing

Select **Share**, start a session, and send the link. Everyone edits the same board in real time.

- Anyone with the link can edit, so share it only with people you trust.
- The relay deletes a session's data about 15 minutes after everyone leaves.
- Stopping a session only disconnects you. Everyone keeps their own copy.

## Features

- A kanban board with drag and drop by mouse, touch, or keyboard
- Card details with priority, a live description, and activity history
- Live sharing with an invite link and a connection status
- Search with `/`, view preferences, and light and dark themes
- Import and export as JSON

## Get started

You need Node.js 20.9 or later.

```bash
cd apps/web
npm install
npm run dev
```

Open [http://app.localhost:3000](http://app.localhost:3000).

To try sharing locally, start the relay in a second terminal:

```bash
cd apps/realtime
npm install
echo "ALLOWED_ORIGINS=http://app.localhost:3000" > .dev.vars
npm run dev
```

## Your data

Projects live in your browser's storage, so clearing site data deletes them. To keep a copy, open the board's menu and choose **Export**. Until encryption ships, the relay can read the changes in a shared session.

## Roadmap

1. End-to-end encryption: AES-GCM, with the key in the URL fragment
2. Presence and live cursors
3. More keyboard controls
4. A "changed while you were away" summary
5. Comments
6. Custom columns: add, rename, and reorder
7. Self-hosting

## Learn more

- [ARCHITECTURE.md](ARCHITECTURE.md): how Huddle stores, merges, and syncs data
- [apps/web/ARCHITECTURE.md](apps/web/ARCHITECTURE.md): the web app in detail