/** Browsers send Origin honestly, so this stops other sites from connecting through visitors' browsers. Not authentication. */
export function isAllowedOrigin(origin: string | null, allowed: string): boolean {
  if (origin === null) return false;
  return allowed
    .split(",")
    .map((entry) => entry.trim())
    .some((entry) => entry !== "" && entry === origin);
}
