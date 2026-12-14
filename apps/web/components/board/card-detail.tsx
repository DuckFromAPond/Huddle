"use client";

// react, yjs, motion
import * as Y from "yjs";
import { useEffect, useId, useState, useRef, useLayoutEffect } from "react";
import {
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
  useReducedMotion,
} from "motion/react";

// context, hooks, libs
import { useCanEdit, useProject } from "@/context/proj-context";
import { useCardActivity } from "@/hooks/use-card-activity";
import { useIsMobile } from "@/hooks/use-mobile";
import { useYText } from "@/hooks/use-y-text";
import {
  cardsMap,
  deleteCard,
  getDescription,
  moveCard,
  orderForIndex,
  setPriority,
  setTitle,
} from "@/lib/doc/cards";
import { applyTextDiff } from "@/lib/doc/detail";
import type { CardEvent } from "@/lib/doc/activity";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  type Card,
  type Priority,
  type ColumnId,
  MAX_TITLE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
} from "@/lib/schema";
import { columnName } from "@/lib/doc/columns";
import { useColumns } from "@/hooks/use-columns";
import { getIdentity, safeColor } from "@/lib/identity";
import { cn } from "@/lib/utils";

// components
import { GripHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Muted, Text, Title } from "@/components/ui/typography";
import { DeleteCardDialog } from "@/components/board/delete-card-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { priorityStyle } from "@/components/board/priority-style";

/** How many activity events show before "Show all". */
const ACTIVITY_PREVIEW = 20;

// calculate time ago for activity log
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});
function timeAgo(ms: number) {
  const min = Math.round((ms - Date.now()) / 60_000);
  if (min > -1) {
    return "just now";
  }

  if (min > -60) {
    return rtf.format(min, "minute");
  }

  const h = Math.round(min / 60);
  if (h > -24) {
    return rtf.format(h, "hour");
  }

  const d = Math.round(h / 24);
  return d > -30 ? rtf.format(d, "day") : dateFmt.format(ms);
}

// for deciding activity log
function describe(e: CardEvent, doc: Y.Doc): React.ReactNode {
  switch (e.type) {
    case "created":
      return "created this card";
    case "imported":
      return "imported this card";
    case "status":
      return (
        <>
          moved this card from{" "}
          <span className="font-medium text-primary">{columnName(doc, e.from)}</span> to{" "}
          <span className="font-medium text-primary">{columnName(doc, e.to)}</span>
        </>
      );
    case "priority":
      return (
        <>
          set priority to{" "}
          <span className={cn("font-medium", priorityStyle(e.to)?.className ?? "text-foreground")}>
            {PRIORITY_LABELS[e.to as Priority] ?? e.to}
          </span>
        </>
      );
    case "renamed":
      return (
        <>
          renamed this card from{" "}
          <span className="font-medium text-foreground"> &quot;{e.from}&quot; </span> to{" "}
          <span className="font-medium text-foreground">&quot;{e.to}&quot;</span>
        </>
      );
    case "comment":
      return `commented: ${e.text}`;
    default:
      return "changed this card";
  }
}

// helper to guard new Date(e.at).toISOString
function isoOrUndefined(ms: number) {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function ActivityItem({ event, doc }: { event: CardEvent; doc: Y.Doc }) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || expanded) return; // while expanded, keep the button so "Show less" stays

    // check if full text is longer than 2 lines, if so then show more button renders
    const check = () => setClamped(el.scrollHeight > el.clientHeight + 1); // +1: sub-pixel rounding
    check();

    // the panel can change width (window resize, phone rotation), which changes the line count
    const observer = new ResizeObserver(check);
    observer.observe(el);

    return () => observer.disconnect();
  }, [expanded]);

  return (
    <li className="flex gap-2 text-sm pt-2">
      <span
        aria-hidden="true"
        className="mt-1.5 size-2 shrink-0 rounded-full"
        style={{ backgroundColor: safeColor(event.by.color) }}
      />
      <div className="min-w-0">
        <Text ref={textRef} className={cn("text-sm wrap-anywhere", !expanded && "line-clamp-2")}>
          <span className="font-medium">{event.by.name} </span>
          {describe(event, doc)}
          <span className="text-muted-foreground">
            {" · "}
            <time dateTime={isoOrUndefined(event.at)} title={isoOrUndefined(event.at)}>
              {timeAgo(event.at)}
            </time>
          </span>
        </Text>

        {clamped && (
          <Button
            variant="link"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            {expanded ? "Show less" : "Show more"}
          </Button>
        )}
      </div>
    </li>
  );
}
// fields for detail component
function CardFields({ card, onDeleted }: { card: Card; onDeleted: () => void }) {
  const { doc } = useProject();
  const canEdit = useCanEdit();
  const columns = useColumns(doc);

  const ids = { title: useId(), status: useId(), priority: useId(), description: useId() };

  const description = getDescription(doc, card.id);
  const descriptionValue = useYText(description);
  const activity = useCardActivity(cardsMap(doc).get(card.id));

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAllActivity, setShowAllActivity] = useState(false);
  const shownActivity = showAllActivity ? activity : activity.slice(0, ACTIVITY_PREVIEW);

  function commitTitle(value: string) {
    const title = value.trim();
    if (title && title !== card.title) {
      setTitle(doc, card.id, title, getIdentity());
    }
  }

  function changeStatus(status: ColumnId) {
    if (status === card.status) return;
    // dropdown alternative to dragging: goes to the bottom of the new column
    moveCard(doc, card.id, status, orderForIndex(doc, status, Infinity, card.id), getIdentity());
  }

  return (
    <>
      {/* native form: Enter saves, and browsers skip that while an IME is composing */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commitTitle(new FormData(e.currentTarget).get("title") as string);
        }}
      >
        <label htmlFor={ids.title} className="sr-only">
          Title
        </label>
        <input
          key={card.title} // reset if the title changes elsewhere
          id={ids.title}
          name="title"
          defaultValue={card.title}
          maxLength={MAX_TITLE_LENGTH}
          readOnly={!canEdit}
          onBlur={(e) => commitTitle(e.currentTarget.value)}
          className="w-full rounded-lg bg-transparent px-1 py-1 text-base font-semibold hover:bg-secondary focus-visible:bg-secondary"
        />
      </form>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <span id={`${ids.status}-label`} className="text-xs font-medium text-muted-foreground">
            Column (status)
          </span>
          <Select
            items={columns.map((c) => ({ value: c.id, label: c.name }))}
            value={card.status}
            onValueChange={(value) => {
              if (value) changeStatus(value as ColumnId);
            }}
            disabled={!canEdit}
          >
            <SelectTrigger
              id={ids.status}
              aria-labelledby={`${ids.status}-label`}
              className={
                "rounded-lg border-transparent bg-background ring-1 ring-border outline-none transition-colors duration-150 ease-out hover:bg-card focus-visible:ring-2 focus-visible:ring-ring dark:bg-background dark:hover:bg-secondary w-full cursor-pointer"
              }
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {columns.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-1.5">
          <span id={`${ids.status}-label`} className="text-xs font-medium text-muted-foreground">
            Column (status)
          </span>
          <Select
            items={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))}
            value={card.priority}
            disabled={!canEdit}
            onValueChange={(value) => {
              if (value) setPriority(doc, card.id, value as Priority, getIdentity());
            }}
          >
            <SelectTrigger
              id={ids.priority}
              aria-labelledby={`${ids.priority}-label`}
              className={
                "rounded-lg border-transparent bg-background ring-1 ring-border outline-none transition-colors duration-150 ease-out hover:bg-card focus-visible:ring-2 focus-visible:ring-ring dark:bg-background dark:hover:bg-secondary w-full cursor-pointer"
              }
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="group grid gap-1.5">
        <label htmlFor={ids.description} className="text-xs font-medium text-muted-foreground">
          Description/Notes
        </label>
        <textarea
          id={ids.description}
          value={descriptionValue}
          maxLength={MAX_DESCRIPTION_LENGTH}
          readOnly={!canEdit || !description}
          placeholder={canEdit ? "Add more detail…" : "No description"}
          onChange={(e) =>
            description && applyTextDiff(description, descriptionValue, e.target.value)
          }
          className={
            "rounded-lg border-transparent bg-background ring-1 ring-border outline-none transition-colors duration-150 ease-out hover:bg-card focus-visible:ring-2 focus-visible:ring-ring dark:bg-background dark:hover:bg-secondary w-full px-3 py-2 text-sm min-h-24 resize-y field-sizing-content group-has-[label:hover]:bg-background dark:group-has-[label:hover]:bg-background"
          }
        />

        {canEdit && (
          <div className="mt-4">
            <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
              Delete card
            </Button>
          </div>
        )}
      </div>

      <section aria-labelledby={`${ids.title}-activity`} className="grid gap-3">
        <Title
          as="h3"
          id={`${ids.title}-activity`}
          className="text-xs font-medium text-muted-foreground"
        >
          Activity
        </Title>
        {activity.length === 0 ? (
          <Muted>No activity yet.</Muted>
        ) : (
          <ol className="grid gap-2.5">
            {shownActivity.map((event) => (
              <ActivityItem
                key={`${event.at}-${event.by.clientId}-${event.type}`}
                event={event}
                doc={doc}
              />
            ))}
          </ol>
        )}
        {!showAllActivity && activity.length > ACTIVITY_PREVIEW && (
          <Button
            variant="link"
            onClick={() => setShowAllActivity(true)}
            className="justify-self-start text-xs text-muted-foreground hover:text-foreground"
          >
            Show all {activity.length}
          </Button>
        )}
      </section>

      <DeleteCardDialog
        cardTitle={card.title}
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() => {
          deleteCard(doc, card.id);
          onDeleted(); // closes the window and clears ?card= from the URL
        }}
      />
    </>
  );
}

/**
 * Floating window for one card. Non-modal: the board stays usable behind it.
 * Drag it by the title bar; Escape closes it. Full screen on phones.
 */
export function CardDetail({ card, onClose }: { card: Card | undefined; onClose: () => void }) {
  const isMobile = useIsMobile();
  const reduceMotion = useReducedMotion();
  const dragControls = useDragControls();
  const windowRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  // kept while closed, so the next card opens where the last window was
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  // how far the window can move and stay on screen (offset* ignores transforms)
  const [bounds, setBounds] = useState({ left: 0, right: 0, top: 0, bottom: 0 });
  const open = card !== undefined;
  useLayoutEffect(() => {
    const win = windowRef.current;
    if (!open || isMobile || !win) return;

    const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

    const measure = () => {
      const next = {
        left: -win.offsetLeft,
        right: Math.max(0, window.innerWidth - win.offsetLeft - win.offsetWidth),
        top: -win.offsetTop,
        bottom: Math.max(0, window.innerHeight - win.offsetTop - win.offsetHeight),
      };
      setBounds(next);
      // pull a remembered position back on screen (smaller window, taller card)
      x.set(clamp(x.get(), next.left, next.right));
      y.set(clamp(y.get(), next.top, next.bottom));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(win);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open, isMobile, x, y]);

  // Opening or switching cards moves focus into the window (so its name is announced);
  // closing by any route (button, Escape, delete, a peer deleting it) gives focus back.
  const cardId = card?.id;

  useEffect(() => {
    const win = windowRef.current;
    const active = document.activeElement;

    if (cardId) {
      if (active instanceof HTMLElement && !win?.contains(active)) openerRef.current = active;
      win?.focus({ preventScroll: true });
      return;
    }

    const opener = openerRef.current;
    const focusWasInWindow = !active || active === document.body || win?.contains(active);
    if (opener && focusWasInWindow && document.contains(opener)) {
      opener.focus({ preventScroll: true });
    }
  }, [cardId]);

  function onKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (e.key !== "Escape" || e.defaultPrevented || e.nativeEvent.isComposing) return;
    // React bubbles events out of portals: ignore Escape from the delete confirm dialog
    if (!e.currentTarget.contains(e.target as Node)) return;
    e.preventDefault();
    onClose();
  }

  function startDrag(e: React.PointerEvent) {
    if (e.button !== 0 || isMobile || (e.target as Element).closest("button")) return;
    dragControls.start(e);
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-40">
      <AnimatePresence>
        {card && (
          <motion.section
            key="card-window"
            ref={windowRef}
            role="dialog"
            aria-modal="false"
            aria-label={card.title || "Card"}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            drag={!isMobile}
            dragListener={false}
            dragControls={dragControls}
            dragMomentum={false}
            dragElastic={0}
            dragConstraints={bounds}
            style={isMobile ? undefined : { x, y }}
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.97 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="pointer-events-auto absolute flex min-h-0 flex-col overflow-hidden bg-popover text-popover-foreground shadow-lg outline-none will-change-transform max-md:inset-0 md:top-16 md:right-4 md:max-h-[80svh] md:w-md md:rounded-xl md:ring-1 md:ring-border"
          >
            {/* title bar: the drag handle */}
            <div
              onPointerDown={startDrag}
              className="flex touch-none items-center gap-2 border-b px-3 py-1.5 select-none md:cursor-grab md:active:cursor-grabbing"
            >
              <GripHorizontal
                aria-hidden="true"
                className="size-4 text-muted-foreground max-md:hidden"
              />
              <span className="flex-1" />
              <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
                <X aria-hidden="true" />
              </Button>
            </div>

            <div className="flex min-h-0 flex-col gap-6 overflow-y-auto p-6">
              <CardFields key={card.id} card={card} onDeleted={onClose} />
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
