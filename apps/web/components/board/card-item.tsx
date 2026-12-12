import { ArrowDown, ArrowUp, CircleAlert, Minus } from "lucide-react";

import { PRIORITY_LABELS } from "@/lib/schema";
import type { Card } from "@/lib/schema";
import { Title, Text } from "@/components/ui/typography";
import type { RemoteChange } from "@/lib/doc/remote-changes";
import { Avatar } from "@/components/board/presence";
import type { Person } from "@/lib/sync/presence";

import { cn } from "@/lib/utils";

// only priorities worth noticing appear on the card face
const SHOWN_PRIORITY = {
  low: { icon: ArrowDown, className: "text-muted-foreground" },
  medium: { icon: Minus, className: "text-foreground" },
  high: { icon: ArrowUp, className: "text-highlight-text" },
  urgent: { icon: CircleAlert, className: "text-destructive" },
} as const;

const MAX_VIEWERS = 2;

/** The compact card in a column (used in sortable-card). */
export function CardItem({
  card,
  remoteChange,
  viewers = [],
}: {
  card: Card;
  remoteChange?: RemoteChange;
  viewers?: Person[];
}) {
  const priority =
    card.priority in SHOWN_PRIORITY
      ? SHOWN_PRIORITY[card.priority as keyof typeof SHOWN_PRIORITY]
      : null;

  const showPriority = priority && card.status !== "done";

  return (
    <article
      data-remote-change={remoteChange}
      className="grid gap-2 rounded-lg bg-card p-3 shadow-xs transition-[box-shadow,background-color] duration-150 ease-out group-hover:shadow-md dark:ring-1 dark:ring-border dark:group-hover:bg-secondary in-data-compact:gap-1 in-data-compact:p-2"
    >
      <Title
        as="h3"
        className={cn(
          "line-clamp-3 text-sm break-words",
          card.status === "done" && "text-muted-foreground",
        )}
      >
        {card.title || "Untitled"}
      </Title>
      {(showPriority || viewers.length > 0) && (
        <div className="flex min-h-5 items-center justify-between gap-2">
          {showPriority ? (
            // icon + word, so the priority isn't shown by color alone
            <Text className={cn("flex items-center gap-1 text-xs font-medium", priority.className)}>
              <priority.icon className="size-3.5" aria-hidden="true" />
              {PRIORITY_LABELS[card.priority]}
            </Text>
          ) : (
            <span />
          )}

          {viewers.length > 0 && (
            <span aria-hidden="true" className="flex -space-x-1">
              {viewers.slice(0, MAX_VIEWERS).map((person) => (
                <Avatar key={person.id} person={person} className="size-5 text-[10px] ring-card" />
              ))}
              {viewers.length > MAX_VIEWERS && (
                <span className="grid size-5 place-items-center rounded-full bg-secondary text-[10px] font-medium ring-2 ring-card">
                  +{viewers.length - MAX_VIEWERS}
                </span>
              )}
            </span>
          )}
        </div>
      )}
    </article>
  );
}
