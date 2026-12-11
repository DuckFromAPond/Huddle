import * as Y from "yjs";
import { cardsMap } from "@/lib/doc/cards";

export type RemoteChange = "added" | "moved" | "edited";

// fields shown on the card face; description and activity changes aren't visible there
const FACE_KEYS = new Set(["title", "priority"]);

/** Reports the cards someone else changed, one batch per remote update. Ignores local edits. */
export function onRemoteCardChanges(
  doc: Y.Doc,
  onChanges: (changes: Map<string, RemoteChange>) => void,
): () => void {
  const map = cardsMap(doc);

  const handler = (events: Y.YEvent<Y.AbstractType<unknown>>[], tx: Y.Transaction) => {
    if (tx.local) return; // updates from the relay come through applyUpdate, which is never local

    const changes = new Map<string, RemoteChange>();
    for (const event of events) {
      if (event.target === map) {
        // cards added (deletions have nothing left to highlight)
        for (const [id, change] of event.changes.keys) {
          if (change.action === "add") {
            changes.set(id, "added");
          }
        }
      } else if (event.path.length === 1) {
        // a field directly on one card; deeper paths are its description or activity
        const id = String(event.path[0]);
        if (changes.has(id)) continue; // "added" wins
        const keys = [...event.changes.keys.keys()];

        if (keys.includes("status") || keys.includes("order")) {
          changes.set(id, "moved");
        } else if (keys.some((k) => FACE_KEYS.has(k))) {
          changes.set(id, "edited");
        }
      }
    }

    if (changes.size > 0) {
      onChanges(changes);
    }
  };

  map.observeDeep(handler);
  return () => map.unobserveDeep(handler);
}
