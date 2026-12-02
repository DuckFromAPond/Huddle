import * as Y from "yjs";
import { nanoid } from "nanoid";
import { generateKeyBetween } from "fractional-indexing";
import { logEvent, newActivityLog } from "@/lib/doc/activity";
import {
  isPriority,
  type ColumnId,
  type Author,
  type Card,
  type Priority,
  cleanCardTitle,
  cleanCardDescription,
} from "@/lib/schema";
import { getColumns, isColumn } from "@/lib/doc/columns";

const KEY_CHARS = /^[0-9A-Za-z]+$/;

// ---------- Helper functions ----------

/** True if `k` is an order key generateKeyBetween will accept. Keys from peers or files are untrusted. */
function isValidKey(key: unknown): key is string {
  if (typeof key !== "string" || !KEY_CHARS.test(key)) return false;
  try {
    generateKeyBetween(key, null);
    return true;
  } catch {
    return false;
  }
}

// note: Y.Map<unknown> is a mapping for one card (title, desc...)
// Y.Map<Y.Map<unknown>> is a mapping of the every cards
export function cardsMap(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap("cards") as Y.Map<Y.Map<unknown>>;
}

function cardEntry(doc: Y.Doc, id: string): Y.Map<unknown> | undefined {
  const card = cardsMap(doc).get(id);
  return card instanceof Y.Map ? card : undefined;
}

/** Plain string comparison for defining order.
 * Fractional-index keys must NOT use localeCompare. */
function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Same order on every user: by order key, then by card id as the tiebreak. */
function compareCards(a: Card, b: Card): number {
  return compareStrings(a.order, b.order) || compareStrings(a.id, b.id);
}

// ---------- Getter/setter ----------

function readCard(doc: Y.Doc, id: string, card: Y.Map<unknown>): Card {
  const description = card.get("description");
  const status = card.get("status");
  const title = card.get("title");
  const priority = card.get("priority");

  return {
    id,
    title: cleanCardTitle(title),
    description:
      description instanceof Y.Text ? cleanCardDescription(description.toString()) : "",
    // unknown column (bad data from a peer or a deleted column) -> show it in the first one
    status: isColumn(doc, status) ? status : getColumns(doc)[0].id,
    priority: isPriority(priority) ? priority : "none",
    order: String(card.get("order") ?? ""),
  };
}

// All cards, or one column's cards, in display order
export function getCards(doc: Y.Doc, status?: ColumnId): Card[] {
  const cards: Card[] = [];
  cardsMap(doc).forEach((card, id) => {
    if (!(card instanceof Y.Map)) return; // if a peer wrote something that isn't a card, skip it

    const c = readCard(doc, id, card);

    if (!status || c.status === status) {
      cards.push(c);
    }
  });
  return cards.sort(compareCards);
}

export function getCard(doc: Y.Doc, id: string): Card | undefined {
  const card = cardEntry(doc, id);
  return card instanceof Y.Map ? readCard(doc, id, card) : undefined;
}

export function createCard(
  doc: Y.Doc,
  input: { status: ColumnId; title: string; priority?: Priority; order?: string },
  by: Author,
  event: "created" | "imported" = "created",
): string {
  const id = nanoid();
  const order = isValidKey(input.order) ? input.order : orderForIndex(doc, input.status, Infinity);
  const cleanTitle = cleanCardTitle(input.title);

  // changes on yjs doc are wrapped in transaction
  doc.transact(() => {
    const card = new Y.Map<unknown>();
    cardsMap(doc).set(id, card); // integrate first, then fill
    card.set("title", cleanTitle);
    card.set("description", new Y.Text());
    card.set("status", isColumn(doc, input.status) ? input.status : getColumns(doc)[0].id);
    card.set("priority", isPriority(input.priority) ? input.priority : "none");
    card.set("order", order);
    card.set("activity", newActivityLog());
    logEvent(card, by, { type: event });
  });

  return id;
}

export function setPriority(doc: Y.Doc, id: string, priority: Priority, by: Author): boolean {
  const card = cardEntry(doc, id);
  if (!card) return false;

  const current = card.get("priority");
  const from: Priority = isPriority(current) ? current : "none";
  if (from === priority) return true; // nothing changed, so write and log nothing

  doc.transact(() => {
    card.set("priority", priority);
    logEvent(card, by, { type: "priority", from, to: priority });
  });
  return true;
}

export function setTitle(doc: Y.Doc, id: string, title: string, by: Author): boolean {
  const card = cardEntry(doc, id);
  if (!card) return false;

  const clean = cleanCardTitle(title);
  if (!clean) return false;

  const old = card.get("title");
  if (old === clean) return true; // same title, so write nothing and log nothing

  doc.transact(() => {
    card.set("title", clean);
    logEvent(card, by, {
      type: "renamed",
      from: typeof old === "string" ? old : "",
      to: clean,
    });
  });
  return true;
}

/** The live Y.Text, for editor bindings and tests. */
export function getDescription(doc: Y.Doc, id: string): Y.Text | undefined {
  const text = cardEntry(doc, id)?.get("description");
  return text instanceof Y.Text ? text : undefined;
}

export function deleteCard(doc: Y.Doc, id: string): boolean {
  const cards = cardsMap(doc);
  if (!cards.has(id)) return false;
  cards.delete(id);
  return true;
}

/** Called once, when the user releases a card.
 *  `columnIds` is the target column's card ids in their final order, with the dragged card already in its new slot.
 *  Using neighbours from that list (not an index into the doc) avoids the same-column bug, where the dragged card counts as its own neighbour. */
export function dropCard(
  doc: Y.Doc,
  cardId: string,
  status: ColumnId,
  columnIds: string[],
  by: Author,
) {
  const index = columnIds.indexOf(cardId);
  if (index === -1) return;

  // helper for fetching the order value of a given id from the doc
  const orderOf = (id: string | undefined): string | null => {
    if (!id) return null;
    const order = cardEntry(doc, id)?.get("order");
    return isValidKey(order) ? order : null;
  };

  // get the order of surrounding card
  let prev: string | null = null;
  for (let i = index - 1; i >= 0; i--) {
    prev = orderOf(columnIds[i]);
    if (prev !== null) break;
  }

  let next: string | null = null;
  for (let i = index + 1; i < columnIds.length; i++) {
    const k = orderOf(columnIds[i]);
    if (k !== null && (prev === null || k > prev)) {
      next = k;
      break;
    }
  }

  // when card is dropped back where it already was: write nothing, so a plain click can't conflict with a peer
  const card = cardsMap(doc).get(cardId);
  const current = card?.get("order");
  if (
    card?.get("status") === status &&
    isValidKey(current) &&
    (prev === null || prev < current) &&
    (next === null || current < next)
  ) {
    return;
  }

  // two peers can briefly leave equal or inverted keys, and generateKeyBetween throws on those
  const order = generateKeyBetween(prev, next);

  moveCard(doc, cardId, status, order, by);
}

// ---------- ordering manipulation ----------

/**
 * returns order key for dropping a card at `index` in a column
 * (index counts the cards as the user sees them, excluding the card being moved).
 */
export function orderForIndex(
  doc: Y.Doc,
  status: ColumnId,
  index: number,
  movingId?: string,
): string {
  const column = getCards(doc, status).filter((c) => c.id !== movingId);
  const clamped = Math.max(0, Math.min(index, column.length));

  // nearest valid key above the drop spot
  let before: string | null = null;
  for (let i = clamped - 1; i >= 0; i--) {
    if (isValidKey(column[i]!.order)) {
      before = column[i]!.order;
      break;
    }
  }

  // nearest valid key below it that is strictly greater (also handles equal keys)
  let after: string | null = null;
  for (const next of column.slice(clamped)) {
    if (isValidKey(next.order) && (before === null || next.order > before)) {
      after = next.order;
      break;
    }
  }

  return generateKeyBetween(before, after);
}

/** status and order change in one transaction. Returns false if the card is gone. */
export function moveCard(
  doc: Y.Doc,
  id: string,
  status: ColumnId,
  order: string,
  by: Author,
): boolean {
  const card = cardEntry(doc, id);
  if (!card) return false;

  const from = card.get("status");

  doc.transact(() => {
    card.set("status", status);
    card.set("order", order);

    if (typeof from === "string" && from !== status) {
      logEvent(card, by, { type: "status", from, to: status });
    }
  });

  return true;
}

// ---------- for alt moving ----------

/** Move a card one slot up (-1) or down (+1) in its column. False at the edges or if the card is gone. */
export function nudgeCard(doc: Y.Doc, id: string, step: -1 | 1, by: Author): boolean {
  const card = getCard(doc, id);
  if (!card) return false;
  const ids = getCards(doc, card.status).map((c) => c.id);
  const to = ids.indexOf(id) + step;
  if (to < 0 || to >= ids.length) return false; // already at the top/bottom: write nothing
  return moveCard(doc, id, card.status, orderForIndex(doc, card.status, to, id), by);
}

/** Move a card to the top or bottom of a column (menus, mobile, keyboard: the non-drag path). */
export function moveCardToColumn(
  doc: Y.Doc,
  id: string,
  status: ColumnId,
  at: "top" | "bottom",
  by: Author,
): boolean {
  if (!getCard(doc, id)) return false;
  return moveCard(doc, id, status, orderForIndex(doc, status, at === "top" ? 0 : Infinity, id), by);
}
