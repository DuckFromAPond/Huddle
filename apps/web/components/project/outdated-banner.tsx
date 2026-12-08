"use client";

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import { CircleAlert } from "lucide-react";

export function OutdatedBanner() {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 rounded-[14px] border bg-card/90 dark:bg-muted px-4 py-3"
    >
      <div className="flex items-center gap-2">
        <CircleAlert className="size-4 shrink-0 text-highlight-text" aria-hidden="true" />
        <Text className="text-sm">
          This project was updated by a newer version of Huddle. You can view it, but editing is off
          until you reload.
        </Text>
      </div>
      <Button size="sm" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </div>
  );
}
