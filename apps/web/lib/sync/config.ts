/** Where the relay lives. Set NEXT_PUBLIC_RELAY_URL when deployed; defaults to `wrangler dev`. */
const RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? "ws://localhost:8787";

/** The project id doubles as the room id (the relay accepts [A-Za-z0-9_-], up to 64 chars). */
export function roomUrl(projectId: string): string {
  return `${RELAY_URL}/rooms/${encodeURIComponent(projectId)}`;
}
