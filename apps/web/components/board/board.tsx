"use client";

// react and next
import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";

// movement with dnd-kit and motion
import { DragDropProvider } from "@dnd-kit/react";
import {
  Accessibility,
  KeyboardSensor,
  PointerActivationConstraints,
  PointerSensor,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/dom";
import { move } from "@dnd-kit/helpers";
import type { Plugins, Sensors } from "@dnd-kit/abstract";
import { MotionConfig } from "motion/react";

// lib, hooks, and context
import { useCanEdit, useProject } from "@/context/proj-context";
import { useSyncSession } from "@/context/sync-context";
import { useCards } from "@/hooks/use-cards";
import { usePreferences } from "@/hooks/use-preferences";
import { dropCard } from "@/lib/doc/cards";
import { type Card, type ColumnId } from "@/lib/schema";
import { useColumns } from "@/hooks/use-columns";
import { getIdentity } from "@/lib/identity";
import { cn } from "@/lib/utils";
import { useRemoteChanges } from "@/hooks/use-remote-changes";
import { usePresence } from "@/hooks/use-presence";
import type { Person } from "@/lib/sync/presence";
import { useAway } from "@/hooks/use-away";

// component
import { OutdatedBanner } from "@/components/project/outdated-banner";
import { BoardColumn } from "@/components/board/board-column";
import { useCardParam } from "@/hooks/use-card-param";
import { CardDetail } from "@/components/board/card-detail";
import { BoardDock } from "@/components/board/board-dock";

type Columns = Record<ColumnId, string[]>;

export function Board() {
  const { doc } = useProject();
  const canEdit = useCanEdit();
  const cards = useCards(doc);
  const columnList = useColumns(doc);
  const away = useAway();
  const { awareness } = useSyncSession();

  const trackRef = useRef<HTMLDivElement>(null);
  // after a drop: the column to land on before snapping comes back (snapping stays off until then)
  const [settleTo, setSettleTo] = useState<number | null>(null);

  // Land on the drop column, then turn snapping back on. Turning it on mid-way makes mandatory
  // snapping jump to whichever column is nearest, which is often not the one you dropped into.
  useLayoutEffect(() => {
    if (settleTo === null) return;
    const track = trackRef.current;
    const column = track?.children[settleTo] as HTMLElement | undefined;

    // desktop has no snapping, so nothing to settle
    if (!track || !column || window.matchMedia("(min-width: 48rem)").matches) {
      setSettleTo(null);
      return;
    }

    const padding = parseFloat(getComputedStyle(track).scrollPaddingInlineStart) || 0;
    const left =
      track.scrollLeft +
      column.getBoundingClientRect().left -
      track.getBoundingClientRect().left -
      padding;

    if (Math.abs(left - track.scrollLeft) < 1) {
      setSettleTo(null); // already in place
      return;
    }

    let debounce: ReturnType<typeof setTimeout> | undefined;
    const finish = () => setSettleTo(null);
    const onScroll = () => {
      clearTimeout(debounce);
      debounce = setTimeout(finish, 150);
    };

    const hasScrollEnd = "onscrollend" in HTMLElement.prototype;
    if (hasScrollEnd) {
      track.addEventListener("scrollend", finish, { once: true });
    } else {
      track.addEventListener("scroll", onScroll);
    }

    const safety = setTimeout(finish, 1000); // never leave snapping off if no event arrives

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left, behavior: reduce ? "instant" : "smooth" });

    return () => {
      clearTimeout(debounce);
      clearTimeout(safety);
      track.removeEventListener("scrollend", finish);
      track.removeEventListener("scroll", onScroll);
    };
  }, [settleTo]);

  // map card into a map of id with card
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  // place cards into respective status column
  const docColumns = useMemo(() => {
    // make status to be key of cols object
    const cols = Object.fromEntries(columnList.map((c) => [c.id, [] as string[]])) as Columns;
    for (const card of cards) cols[card.status]?.push(card.id);
    return cols;
  }, [cards, columnList]);

  // for react to render preview
  const [preview, setPreview] = useState<Columns | null>(null);
  const previewRef = useRef<Columns | null>(null);
  const updatePreview = (next: Columns | null) => {
    previewRef.current = next;
    setPreview(next);
  };

  const [activeId, setActiveId] = useState<string | null>(null);

  const columns = preview ?? docColumns;
  const dragging = preview !== null;
  const targetColumn =
    preview && activeId ? columnList.find((c) => preview[c.id]?.includes(activeId))?.id : undefined;

  const prefs = usePreferences();
  const [addingTo, setAddingTo] = useState<ColumnId | null>(null); // which column's Add card input is open

  const addCardToFirstColumn = useCallback(() => setAddingTo(columnList[0].id), [columnList]);

  const [query, setQuery] = useState("");
  const cleanQuery = query.trim().toLowerCase();

  const [moveMessage, setMoveMessage] = useState("");

  // a status region only announces a CHANGE, so moving the same card "up" twice
  // would say nothing the second time: clear it, then set it on the next frame
  const announceMove = useCallback((message: string) => {
    setMoveMessage("");
    requestAnimationFrame(() => setMoveMessage(message));
  }, []);

  const isVisible = (card: Card) => !cleanQuery || card.title.toLowerCase().includes(cleanQuery);
  const matchCount = cleanQuery ? cards.filter(isVisible).length : cards.length;

  // no dragging while searching: hidden cards would make the drop position wrong
  const canDrag = canEdit && !cleanQuery;

  const { cardId, openCard, closeCard } = useCardParam();

  // tell the session which card user have open (null when none)
  useEffect(() => {
    awareness?.setLocalStateField("card", away ? null : (cardId ?? null));
  }, [awareness, cardId, away]);

  // what other people just changed: not during your own drag, and not the card you have open
  const remoteChanges = useRemoteChanges(doc, { paused: dragging, ignoreId: cardId });

  const openedCard = cardId ? cardById.get(cardId) : undefined;

  const lookup = useRef({ cardById, columns, columnList });

  useEffect(() => {
    lookup.current = { cardById, columns, columnList };
  });

  // Screen-reader announcements use card titles and column names, not random ids.
  // They read the latest data through a ref, so the plugin is configured only once.
  const plugins = useMemo(() => {
    // titles and column names travel with the dragged/hovered elements (their `data`)
    const titleOf = (entity?: { data?: Record<string, unknown> } | null) =>
      String(entity?.data?.title ?? "card");

    const columnOf = (entity?: { data?: Record<string, unknown> } | null) =>
      entity?.data?.columnName as string | undefined;

    // configure accessiblity with dnd-dom
    const accessibility = Accessibility.configure({
      announcements: {
        dragstart: ({ operation }: DragStartEvent) => `Picked up ${titleOf(operation.source)}.`,
        dragover: ({ operation }: DragOverEvent) => {
          const col = columnOf(operation.target);
          return col ? `${titleOf(operation.source)} is over ${col}.` : undefined;
        },
        dragend: ({ operation, canceled }: DragEndEvent) => {
          const title = titleOf(operation.source);
          if (canceled) return `Cancelled. ${title} went back to where it was.`;
          const col = columnOf(operation.target);
          return col ? `Dropped ${title} in ${col}.` : `Dropped ${title}.`;
        },
      },
      screenReaderInstructions: {
        draggable:
          "Press Enter to open a card. To move it, press Space to pick it up, use the arrow keys to move it within or between columns, then press Space to drop it. Press Escape to cancel.",
      },
    });

    // replace the default accessibility plugin, keep every other default
    return (defaults: Plugins): Plugins => [
      ...defaults.filter(
        (p) => p !== Accessibility && !("plugin" in p && p.plugin === Accessibility),
      ),
      accessibility,
    ];
  }, []);

  // dnd-kit's default uses both Space and Enter to pick up so keep Space, free Enter for opening
  const sensors = useMemo(
    () =>
      (defaults: Sensors): Sensors => [
        ...defaults.filter(
          (s) =>
            s !== KeyboardSensor &&
            !("plugin" in s && s.plugin === KeyboardSensor) &&
            s !== PointerSensor &&
            !("plugin" in s && s.plugin === PointerSensor),
        ),
        // a click stays a click: mouse drags start after 5px of movement,
        // touch drags after a 250ms press-and-hold (so swiping still scrolls)
        PointerSensor.configure({
          activationConstraints(event) {
            if (event.pointerType === "touch") {
              return [new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })];
            }
            return [new PointerActivationConstraints.Distance({ value: 5 })];
          },
        }),
        KeyboardSensor.configure({
          keyboardCodes: {
            start: ["Space"], // Enter is freed for opening the card detail
            cancel: ["Escape"],
            end: ["Space", "Tab"],
            up: ["ArrowUp"],
            down: ["ArrowDown"],
            left: ["ArrowLeft"],
            right: ["ArrowRight"],
          },
        }),
      ],
    [],
  );

  const people = usePresence();

  // who else has each card open
  const viewersByCard = useMemo(() => {
    const map = new Map<string, Person[]>();
    for (const person of people) {
      if (person.isYou || !person.card) continue;
      map.set(person.card, [...(map.get(person.card) ?? []), person]);
    }
    return map;
  }, [people]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-compact={prefs.compactCards || undefined}
        className="relative flex min-h-0 flex-1 flex-col"
      >
        {!canEdit && (
          <div className="px-6 pb-3">
            <OutdatedBanner />
          </div>
        )}

        <DragDropProvider
          plugins={plugins}
          sensors={sensors}
          onDragStart={(event) => {
            setActiveId(String(event.operation.source?.id ?? ""));
            updatePreview(docColumns);
          }}
          // when hovering over a column, let react render it and not dnd-kit
          onDragOver={(event) => {
            if (!previewRef.current) return;
            // React moves the card (even into another column), so React's record of the page stays true
            updatePreview(move(previewRef.current, event));
            // and dnd-kit doesn't move it as well: exactly one thing changes the page during a drag
            event.preventDefault();
          }}
          onDragEnd={(event) => {
            const cols = previewRef.current;
            const id = String(event.operation.source?.id ?? "");

            if (!event.canceled && cols && canEdit) {
              const to = columnList.find((c) => cols[c.id]?.includes(id))?.id;
              if (to) {
                // writes nothing if unchanged
                dropCard(doc, id, to, cols[to], getIdentity());
              }
            }

            // the column the card ends up in: where it was dropped, or where it started if cancelled
            const layout = !event.canceled && cols ? cols : docColumns;
            const landing = columnList.findIndex((c) => layout[c.id]?.includes(id));
            setSettleTo(landing >= 0 ? landing : null);

            updatePreview(null); // the doc now holds the same order, so nothing jumps
            setActiveId(null);
          }}
        >
          <div
            ref={trackRef}
            className={cn(
              "flex min-h-0 flex-1 items-start gap-3 overflow-x-auto px-4 pb-6 md:gap-4 md:px-6",
              // mobile: swipe one column at a time; desktop: free layout
              "snap-x snap-mandatory scroll-px-4 md:snap-none",
              // off during a drag and until the drop has landed
              (dragging || settleTo !== null) && "snap-none",
            )}
          >
            {columnList.map((col) => (
              <BoardColumn
                key={col.id}
                status={col.id}
                name={col.name}
                cards={(columns[col.id] ?? [])
                  .map((id) => cardById.get(id))
                  .filter((c): c is Card => !!c && isVisible(c))}
                canEdit={canDrag} // no dragging while searching
                adding={addingTo === col.id}
                onAddingChange={(open) => setAddingTo(open ? col.id : null)}
                highlighted={targetColumn === col.id}
                onOpenCard={openCard}
                remoteChanges={remoteChanges}
                onCardMoved={announceMove}
                viewersByCard={viewersByCard}
              />
            ))}
          </div>
        </DragDropProvider>

        {/* screen reader only text */}
        <p role="status" className="sr-only">
          {moveMessage}
        </p>

        {/* closes itself if the open card is deleted */}
        <CardDetail card={openedCard} onClose={closeCard} />

        <BoardDock
          canEdit={canEdit}
          onAddCard={addCardToFirstColumn}
          query={query}
          onQueryChange={setQuery}
          matchCount={matchCount}
          totalCount={cards.length}
        />
      </div>
    </MotionConfig>
  );
}
