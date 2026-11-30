import * as Y from "yjs";
import type { Author, Priority, ColumnId } from "@/lib/schema";

type Base = { by: Author & { clientId: number }; at: number };

// all possible case a card could appear in the activity log as
export type CardEvent =
  | (Base & { type: "created" })
  | (Base & { type: "status"; from: ColumnId; to: ColumnId })
  | (Base & { type: "priority"; from: Priority; to: Priority })
  | (Base & { type: "renamed"; from: string; to: string })
  | (Base & { type: "comment"; text: string })
  | (Base & { type: "imported" });

const EVENT_TYPES = new Set(["created", "status", "priority", "renamed", "comment", "imported"]);

// split card to only have its type, from, to
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewCardEvent = DistributiveOmit<CardEvent, "by" | "at">;

const MAX_ACTIVITY = 100; // comments don't count toward this cap

/** clean up old activities */
function trimActivity(log: Y.Array<CardEvent>) {
  const events = log.toArray();
  let excess = events.filter((e) => e?.type !== "comment").length - MAX_ACTIVITY;
  if (excess <= 0) return;

  // find the oldest non-comment entries, oldest first
  const toDelete: number[] = [];
  for (let i = 0; i < events.length && excess > 0; i++) {
    if (events[i]?.type !== "comment") {
      toDelete.push(i);
      excess--;
    }
  }

  // delete from the end, so the earlier indexes are still correct
  for (const i of toDelete.reverse()) {
    log.delete(i, 1);
  }
}

// Create the array when the card is created, never lazily:
// two clients lazily doing card.set("activity", new Y.Array()) would
// overwrite each other and lose events.
export function newActivityLog() {
  return new Y.Array<CardEvent>();
}

// Call inside the same doc.transact() as the change it describes.
// The card must already be added to the doc.
export function logEvent(card: Y.Map<unknown>, by: Author, event: NewCardEvent) {
  const log = card.get("activity") as Y.Array<CardEvent> | undefined;

  if (!log || !card.doc) return;

  log.push([
    { ...event, by: { ...by, clientId: card.doc.clientID }, at: Date.now() } satisfies CardEvent,
  ]);

  trimActivity(log);
}

/** Events come from peers and files: check everything the UI reads before showing one. */
function isCardEvent(value: unknown): value is CardEvent {
  if (typeof value !== "object" || value === null) return false;

  const event = value as Record<string, unknown>;
  const by = event.by as Record<string, unknown> | null | undefined;

  // valid type check
  if (typeof event.type !== "string" || !EVENT_TYPES.has(event.type)) return false;
  if (!Number.isFinite(event.at)) return false;
  if (typeof by !== "object" || by === null) return false;
  if (typeof by.id !== "string" || typeof by.name !== "string" || typeof by.color !== "string")
    return false;

  // fields the activity feed renders must be strings, or React throws on them
  if ("from" in event && typeof event.from !== "string") return false;
  if ("to" in event && typeof event.to !== "string") return false;
  if (event.type === "comment" && typeof event.text !== "string") return false;

  return true;
}

export function activityFromLog(log: Y.Array<CardEvent>): CardEvent[] {
  return log.toArray().filter(isCardEvent).reverse();
}

/** Newest first, from card's Y.Map to return logs*/
export function getActivity(card: Y.Map<unknown>): CardEvent[] {
  const log = card.get("activity") as Y.Array<CardEvent> | undefined;
  return log ? activityFromLog(log) : [];
}
