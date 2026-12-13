"use client";

import { useState, memo } from "react";
import { ArrowDown, ArrowUp, MoreHorizontal } from "lucide-react";
import { useCanEdit, useProject } from "@/context/proj-context";
import { moveCardToColumn, nudgeCard } from "@/lib/doc/cards";
import type { Card } from "@/lib/schema";
import { useColumns } from "@/hooks/use-columns";
import { getIdentity } from "@/lib/identity";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteCard } from "@/lib/doc/cards";
import { DeleteCardDialog } from "@/components/board/delete-card-dialog";

/** The non-drag way to move a card: needed on touch screens and for WCAG 2.5.7. */
export const CardMenu = memo(function CardMenu({
  card,
  isFirst,
  isLast,
  onMoved,
}: {
  card: Card;
  isFirst: boolean;
  isLast: boolean;
  onMoved: (message: string) => void;
}) {
  const { doc } = useProject();
  const columns = useColumns(doc);
  const canEdit = useCanEdit();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!canEdit) return null;

  const title = `"${card.title || "Untitled"}"`;
  // after a move to another column this menu unmounts, so put focus on the card in its new spot
  const focusCard = () =>
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-card-id="${card.id}"]`)?.focus(),
    );

  function handleDelete() {
    // pick where focus goes before the card disappears: the next card, else the previous one
    const el = document.querySelector<HTMLElement>(`[data-card-id="${card.id}"]`);
    const li = el?.closest("li");
    const neighbour = (
      li?.nextElementSibling ?? li?.previousElementSibling
    )?.querySelector<HTMLElement>("[data-card-id]");

    deleteCard(doc, card.id);
    setConfirmDelete(false);
    onMoved(`Deleted ${title}.`);
    requestAnimationFrame(() => neighbour?.focus());
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Move ${card.title || "Untitled"}`}
          className={
            "cursor-pointer absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-md text-muted-foreground " +
            "hover:bg-secondary-hover focus-visible:ring-2 focus-visible:ring-ring outline-none " +
            // desktop: show on hover/focus; touch screens (no hover): always visible, bigger target
            "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 " +
            "[@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:size-10"
          }
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </DropdownMenuTrigger>

        <DropdownMenuContent>
          <DropdownMenuItem
            disabled={isFirst}
            onClick={() => {
              nudgeCard(doc, card.id, -1, getIdentity());
              focusCard();
              onMoved(`Moved ${title} up.`);
            }}
          >
            <ArrowUp aria-hidden="true" /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isLast}
            onClick={() => {
              nudgeCard(doc, card.id, 1, getIdentity());
              focusCard();
              onMoved(`Moved ${title} down.`);
            }}
          >
            <ArrowDown aria-hidden="true" /> Move down
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuLabel>Move to</DropdownMenuLabel>
            {columns
              .filter((c) => c.id !== card.status)
              .map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onClick={() => {
                    moveCardToColumn(doc, card.id, c.id, "bottom", getIdentity());
                    focusCard();
                    onMoved(`Moved ${title} to ${c.name}.`);
                  }}
                >
                  {c.name}
                </DropdownMenuItem>
              ))}
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
            Delete card
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DeleteCardDialog
        cardTitle={card.title}
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={handleDelete}
      />
    </>
  );
});
