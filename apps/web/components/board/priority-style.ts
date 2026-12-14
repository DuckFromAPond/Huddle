import { ArrowDown, ArrowUp, CircleAlert, Minus } from "lucide-react";

/** Icon and text color for each priority, shared by the card item and the activity log (card detail). */
export const PRIORITY_STYLE = {
  low: { icon: ArrowDown, className: "text-muted-foreground" },
  medium: { icon: Minus, className: "text-foreground" },
  high: { icon: ArrowUp, className: "text-highlight-text" },
  urgent: { icon: CircleAlert, className: "text-destructive" },
} as const;

export function priorityStyle(p: string) {
  return p in PRIORITY_STYLE ? PRIORITY_STYLE[p as keyof typeof PRIORITY_STYLE] : null;
}
