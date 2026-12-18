# Huddle

Huddle is a local-first kanban app for short-lived collaborations: a class project, a hackathon, or a small feature. Share a board with a link and edit it together in real time.

<img width="1917" height="862" alt="Screenshot 2026-12-14 022136" src="https://github.com/user-attachments/assets/fc116ae5-2be6-4904-aa9e-94f9324dd059" />

> **Status:** version 1.0 is out! The board, live sharing, and end-to-end encryption all work, and more is on the [roadmap](#roadmap).

## Why Huddle

Tools like Jira and Linear target long-running teams: before you can track three tasks with two friends, everyone needs an account and a workspace. Huddle skips that step entirely, while trying to keep what makes those apps worth using. Your data stays in your browser, and shared boards are end-to-end encrypted, so not even the server can read them.

- **No sign-up:** open the app and start. Share a board by sending a link.
- **Private:** a project you never share never touches the network.
- **Secure:** the encryption key travels in the link's `#fragment`, which browsers never send to a server, and no accounts means no passwords to leak.
- **Accessible:** everything works with a keyboard and a screen reader, and Huddle respects your text-size and reduced-motion settings.
- **No conflicts:** each project is a [Yjs](https://yjs.dev) document, so offline and simultaneous edits merge automatically.

## Sharing

Select **Share**, start a session, and send the link. Everyone edits the same board in real time, and avatars show who's here and which card each person has open.

- Anyone with the link can edit, so share it only with people you trust.
- **Stop session** disconnects only you. Everyone else stays connected, and you keep your copy.
- Edits made while disconnected, offline or after stopping, stay on your device and merge in the next time you join.
- **Reset link** creates a new key, so old links stop working. Anyone still on the old link keeps editing apart from you until they open the new one.
- The relay deletes a session's data about 15 minutes after everyone leaves. Nothing is lost: the next person to join uploads their copy.


https://github.com/user-attachments/assets/725c974c-e1bd-4992-a5ee-4c531dc1e1a5


## Features

- A kanban board with drag and drop, including by keyboard
- Card details with priority, a shared description, and activity history
- Live sharing through a persistent link
- Search with `/`, and light and dark themes
- Import and export as JSON

## Get started

You need Node.js 22 or later.

1. Start the web app:

   ```bash
   cd apps/web
   cp .env.example .env.local
   npm install
   npm run dev
   ```

2. Open [http://localhost:3000](http://localhost:3000).

To try sharing locally, start the relay in a second terminal:

```bash
cd apps/realtime
cp .dev.vars.example .dev.vars
npm install
npm run dev
```

The defaults in both example files work for local development, so you don't need to edit them.

### Environment variables

| App             | File         | Variable                | Purpose                                                                    |
| --------------- | ------------ | ----------------------- | -------------------------------------------------------------------------- |
| `apps/web`      | `.env.local` | `NEXT_PUBLIC_RELAY_URL` | The relay's address. Defaults to `ws://localhost:8787` in development.     |
| `apps/realtime` | `.dev.vars`  | `ALLOWED_ORIGINS`       | A comma-separated list of origins that may connect. Matches are exact.     |

`wrangler.jsonc` holds the production `ALLOWED_ORIGINS`, and `.dev.vars` replaces it locally. Without `.dev.vars`, the relay refuses connections from localhost

## Deploy

1. Deploy the relay from `apps/realtime`. Set `ALLOWED_ORIGINS` in the vars block of `wrangler.jsonc` to your app's origin, for example https://huddle.example.com, then run:

   ```bash
   npx wrangler deploy
   ```

2. Deploy `apps/web` to any Next.js host. Set `NEXT_PUBLIC_RELAY_URL` to the relay's `wss://` address in the host's settings before you build. The build bakes it into the client code, and the app refuses a missing or `ws://` address in production.

## Your data

Projects live in your browser's storage, so clearing site data deletes them. To keep a copy, open the board's menu and choose **Export**.

## Roadmap

1. More keyboard controls
2. A "changed while you were away" summary
3. Comments
4. Custom columns: add, rename, and reorder
5. Landing page
6. Self-hosting without cloudflare

## Learn more

- [ARCHITECTURE.md](ARCHITECTURE.md): how the parts fit together, and the security model
- [apps/web/ARCHITECTURE.md](apps/web/ARCHITECTURE.md): the web app, the data model, and sync
- [apps/realtime/ARCHITECTURE.md](apps/realtime/ARCHITECTURE.md): the relay
