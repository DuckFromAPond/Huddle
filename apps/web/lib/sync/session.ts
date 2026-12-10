import { isSessionKeyText } from "@/lib/sync/crypto";

const keyItem = (projectId: string) => `huddle:share-key:${projectId}`;
const activeItem = (projectId: string) => `huddle:in-session:${projectId}`;

/** The key in the address bar's #fragment, if it holds one. */
export function readHashKey(): string | null {
  const text = window.location.hash.slice(1);
  return isSessionKeyText(text) ? text : null;
}

/** This project's link key: an invite link's key wins (and is saved), otherwise the saved one. */
export function sessionKeyFor(projectId: string): string | null {
  const fromLink = readHashKey();
  if (fromLink) {
    write(window.localStorage, keyItem(projectId), fromLink);
    return fromLink;
  }
  const saved = read(window.localStorage, keyItem(projectId));
  return saved && isSessionKeyText(saved) ? saved : null;
}

/** Should opening this project join its session right away? (invite link, or a refresh while sharing) */
export function isSessionActive(projectId: string): boolean {
  return readHashKey() !== null || read(window.sessionStorage, activeItem(projectId)) === "1";
}

/** Saves the key, marks this tab as in the session, and shows the invite link in the address bar. */
export function enterSession(projectId: string, key: string): void {
  write(window.localStorage, keyItem(projectId), key);
  write(window.sessionStorage, activeItem(projectId), "1");
  if (window.location.hash.slice(1) !== key) {
    setHash(key);
  }
}

/** Stop session: this tab leaves and a refresh won't rejoin. The link itself keeps working. */
export function leaveSession(projectId: string): void {
  remove(window.sessionStorage, activeItem(projectId));
  if (readHashKey()) {
    setHash(""); // only clear a #fragment that is a key
  }
}

/** Reset link: forgets the key, so the next share makes a new one and every old link stops working. */
export function forgetShareKey(projectId: string): void {
  remove(window.localStorage, keyItem(projectId));
}

/** The link to send people. */
export function inviteUrl(projectId: string, key: string): string {
  return `${window.location.origin}/projects/${encodeURIComponent(projectId)}#${key}`;
}

// storage can be blocked (privacy settings); the #fragment still works without it
function read(storage: Storage, item: string): string | null {
  try {
    return storage.getItem(item);
  } catch {
    return null;
  }
}
function write(storage: Storage, item: string, value: string) {
  try {
    storage.setItem(item, value);
  } catch {
    // blocked: nothing saved
  }
}
function remove(storage: Storage, item: string) {
  try {
    storage.removeItem(item);
  } catch {
    // blocked: nothing was saved
  }
}

function setHash(hash: string) {
  const { pathname, search } = window.location;
  window.history.replaceState(
    window.history.state,
    "",
    pathname + search + (hash ? `#${hash}` : ""),
  );
}
