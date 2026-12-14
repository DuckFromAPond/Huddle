"use client";

import Link from "next/link";
import { Download, Home, Menu, Upload, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useState } from "react";
import { IconSwap } from "@/components/ui/icon-swap";
import { useRecentProjects } from "@/hooks/use-recent-projects";
import { DockTip } from "@/components/board/dock-tooltip";
import { projectPath } from "@/lib/routes";

/** The board's burger menu: navigation and file actions */
export function BoardMenu({
  currentId,
  onImport,
  onExport,
  onDelete,
}: {
  currentId: string;
  onImport: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const { recent } = useRecentProjects();
  const others = recent.filter((p) => p.id !== currentId);
  const [open, setOpen] = useState(false);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DockTip label="Menu" disabled={open}>
        <DropdownMenuTrigger
          render={
            <Button
              data-hover-item
              variant="ghost"
              className="hover:bg-transparent dark:hover:bg-transparent"
              size="icon-sm"
              aria-label="Menu"
            />
          }
        >
          <IconSwap from={Menu} to={X} swapped={open} />
        </DropdownMenuTrigger>
      </DockTip>
      <DropdownMenuContent side="top" align="start" sideOffset={10} className="w-32">
        <DropdownMenuItem render={<Link href="/projects" />}>
          <Home className="size-4" aria-hidden="true" /> All projects
        </DropdownMenuItem>

        {others.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>Recent</DropdownMenuLabel>
            {others.map((p) => (
              <DropdownMenuItem key={p.id} render={<Link href={projectPath(p.id)} />}>
                <span className="truncate">{p.title}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuLabel>Project</DropdownMenuLabel>
          <DropdownMenuItem onClick={onImport}>
            <Upload className="size-4" aria-hidden="true" /> Import
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onExport}>
            <Download className="size-4" aria-hidden="true" /> Export
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2 className="size-4" aria-hidden="true" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
