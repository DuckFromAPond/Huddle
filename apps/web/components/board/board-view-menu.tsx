"use client";

import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePreferences } from "@/hooks/use-preferences";
import { setPreference } from "@/lib/preferences";
import { DockTip } from "@/components/board/dock-tooltip";
import { IconSwap } from "@/components/ui/icon-swap";

/** Board preferences/view toggles. Ticking keeps the menu open. */
export function BoardViewMenu() {
  const prefs = usePreferences();
  const [open, setOpen] = useState(false);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DockTip label="Preferences" disabled={open}>
        <DropdownMenuTrigger
          render={
            <Button
              data-hover-item
              variant="ghost"
              size="icon-sm"
              aria-label="Preferences"
              className="hover:bg-transparent dark:hover:bg-transparent"
            />
          }
        >
          <IconSwap from={SlidersHorizontal} to={X} swapped={open} />
        </DropdownMenuTrigger>
      </DockTip>

      <DropdownMenuContent side="top" align="start" sideOffset={10} className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>View</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={prefs.dotBackground}
            onCheckedChange={(v) => setPreference("dotBackground", v)}
            className={"cursor-pointer"}
          >
            Dot background
          </DropdownMenuCheckboxItem>

          <DropdownMenuCheckboxItem
            checked={prefs.compactCards}
            onCheckedChange={(v) => setPreference("compactCards", v)}
            className={"cursor-pointer"}
          >
            Compact cards
          </DropdownMenuCheckboxItem>

          <DropdownMenuCheckboxItem
            checked={prefs.cardTilt}
            onCheckedChange={(v) => setPreference("cardTilt", v)}
            className="cursor-pointer"
          >
            Tilt while dragging
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
