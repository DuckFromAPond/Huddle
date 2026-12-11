import { ArrowDown, ArrowUp, CircleAlert, Minus } from "lucide-react";

import { PRIORITY_LABELS } from "@/lib/schema";
import type { Card } from "@/lib/schema";
import { Title, Text } from "@/components/ui/typography";
import type { RemoteChange } from "@/lib/doc/remote-changes";

import { cn } from "@/lib/utils";

// only priorities worth noticing appear on the card face
const SHOWN_PRIORITY = {
  low: { icon: ArrowDown, className: "text-muted-foreground" },
  medium: { icon: Minus, className: "text-foreground" },
  high: { icon: ArrowUp, className: "text-highlight-text" },
  urgent: { icon: CircleAlert, className: "text-destructive" },
} as const;

/** The compact card in a column (used in sortable-card). */
export function CardItem({ card, remoteChange }: { card: Card; remoteChange?: RemoteChange }) {
  const priority =
    card.priority in SHOWN_PRIORITY
      ? SHOWN_PRIORITY[card.priority as keyof typeof SHOWN_PRIORITY]
      : null;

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
      {priority && card.status !== "done" && (
        // icon + word, so the priority isn't shown by color alone
        <Text className={cn("flex items-center gap-1 text-xs font-medium", priority.className)}>
          <priority.icon className="size-3.5" aria-hidden="true" />
          {PRIORITY_LABELS[card.priority]}
        </Text>
      )}
    </article>
  );
}
