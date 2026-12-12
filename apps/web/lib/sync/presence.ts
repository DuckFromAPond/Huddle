import { safeColor } from "@/lib/identity";

/** A user in session */
export interface PresenceUser {
  id: string;
  name: string;
  color: string;
}

/** What each client shares */
export interface PresenceState {
  user: PresenceUser;
  card: string | null;
}

export interface Person extends PresenceUser {
  /** This person is current user. */
  isYou: boolean;
  /** The card this person has open. A peer's value: check it exists before using it. */
  card: string | null;
}

const MAX_NAME = 40;

/** Turns whatever a peer sent into a safe user, or null if it isn't one. */
export function readUser(state: unknown): PresenceUser | null {
  if (typeof state !== "object" || state === null) return null;

  const user = (state as { user?: unknown }).user;
  if (typeof user !== "object" || user === null) return null;

  const { id, name, color } = user as Record<string, unknown>;
  if (typeof id !== "string" || id === "" || typeof name !== "string") return null;

  return {
    id: id.slice(0, 64),
    name: name.trim().slice(0, MAX_NAME) || "Someone",
    color: safeColor(color),
  };
}

function readCard(state: unknown): string | null {
  const card = (state as { card?: unknown } | null)?.card;
  return typeof card === "string" && card.length <= 64 ? card : null;
}

/**
 * Everyone in the session from current user first, then by name. One entry per person:
 * the same identity open in two tabs counts once.
 */
export function listPeople(states: Map<number, unknown>, ownClientId: number): Person[] {
  const me = readUser(states.get(ownClientId));
  const people = new Map<string, Person>();
  if (me) {
    people.set(me.id, { ...me, isYou: true, card: readCard(states.get(ownClientId)) });
  }

  for (const [clientId, state] of states) {
    if (clientId === ownClientId) continue;
    const user = readUser(state);

    if (!user || people.has(user.id)) continue;
    people.set(user.id, {
      ...user,
      isYou: user.id === me?.id,
      card: readCard(state),
    });
  }

  return [...people.values()].sort(
    (a, b) => Number(b.isYou) - Number(a.isYou) || a.name.localeCompare(b.name),
  );
}
