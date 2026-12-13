/** Where the relay lives. Set NEXT_PUBLIC_RELAY_URL on deployed; defaults to `wrangler dev`. */
function relayUrl(): string {
  const url = process.env.NEXT_PUBLIC_RELAY_URL;
  if (url) {
    if (process.env.NODE_ENV === "production" && !url.startsWith("wss://")) {
      throw new Error("NEXT_PUBLIC_RELAY_URL must use wss:// in production");
    }
    return url;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXT_PUBLIC_RELAY_URL is not set");
  }
  return "ws://localhost:8787";
}
/** The relay address for a room. Room ids come from roomIdForKey (the relay accepts [A-Za-z0-9_-], up to 64 chars). */
export function roomUrl(projectId: string): string {
  return `${relayUrl()}/rooms/${encodeURIComponent(projectId)}`;
}
