/** Where the relay lives. Set NEXT_PUBLIC_RELAY_URL on deployed; defaults to `wrangler dev`. */
function relayUrl(): string {
  return process.env.NEXT_PUBLIC_RELAY_URL ?? "ws://localhost:8787";
}

/** The relay address for a room. Room ids come from roomIdForKey (the relay accepts [A-Za-z0-9_-], up to 64 chars). */
export function roomUrl(projectId: string): string {
  return `${relayUrl()}/rooms/${encodeURIComponent(projectId)}`;
}
