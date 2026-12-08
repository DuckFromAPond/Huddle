/** Where the relay lives. Set NEXT_PUBLIC_RELAY_URL on deployed; defaults to `wrangler dev`. */
function relayUrl(): string {
  return process.env.NEXT_PUBLIC_RELAY_URL ?? "ws://localhost:8787";
}

/** The project id doubles as the room id (the relay accepts [A-Za-z0-9_-], up to 64 chars). */
export function roomUrl(projectId: string): string {
  return `${relayUrl()}/rooms/${encodeURIComponent(projectId)}`;
}

/**
 * Marks an invite link: opening it joins the session.
 * the #fragment is never sent to any server.
 */
export const JOIN_HASH = "#join";

/** The link to send people. Browser only. */
export function inviteUrl(projectId: string): string {
  return `${window.location.origin}/projects/${encodeURIComponent(projectId)}${JOIN_HASH}`;
}

/** True when the page was opened from an invite link. Browser only. */
export function isJoinLink(): boolean {
  return window.location.hash === JOIN_HASH;
}

/** Adds or removes the invite marker in the address bar, so a refresh rejoins (or doesn't). Browser only. */
export function setJoinHash(on: boolean): void {
  // no-op when already right; also avoids rewriting the URL of a page we just navigated to
  if (isJoinLink() === on) {
    return;
  }

  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search + (on ? JOIN_HASH : ""));
}
