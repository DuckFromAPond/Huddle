// Who's in the live session: small stacked avatars (for the Share button) and a list (for the dialog).

"use client";

import { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useProject } from "@/context/proj-context";
import { useCards } from "@/hooks/use-cards";
import { useCardParam } from "@/hooks/use-card-param";
import { usePresence } from "@/hooks/use-presence";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import type { Person } from "@/lib/sync/presence";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

// max number of the face bubbles to show who's in room
const MAX_FACES = 3;

const POP = { type: "spring", bounce: 0, duration: 0.25 } as const;
const FACE = {
  initial: { opacity: 0, scale: 0.5 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.5 },
  transition: POP,
};

// split by what seen as as one characters
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const chars = (s: string) => Array.from(graphemes.segment(s), (g) => g.segment);

/** Two characters: the first letter of the first two words, or the first two letters of one word. */
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length > 1) {
    return (chars(words[0])[0] + chars(words[1])[0]).toLocaleUpperCase();
  }
  const [first = "", second = ""] = chars(words[0]);
  return first.toLocaleUpperCase() + second;
}

/** A colored circle with the person's first letter. Decorative: names are given as text elsewhere. */
export function Avatar({ person, className }: { person: Person; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full text-[0.625rem] font-medium tracking-tight text-white ring-2 ring-background",
        className,
      )}
      style={{ backgroundColor: person.color }}
    >
      {initials(person.name)}
    </span>
  );
}

/** Everyone else in the session as stacked faces; opens a list of who's here and what they're viewing. */
export function PeopleButton() {
  const people = usePresence();
  const { doc } = useProject();
  const cards = useCards(doc);
  const { openCard } = useCardParam();
  const [open, setOpen] = useState(false);

  const others = people.filter((p) => !p.isYou);

  const shown = others.slice(0, MAX_FACES);
  const extra = others.length - shown.length;

  // a peer's card id is untrusted: only show it if that card exists here
  const titleOf = (id: string | null) => {
    const card = id ? cards.find((c) => c.id === id) : undefined;
    return card ? card.title || "Untitled" : null;
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {others.length > 0 && (
          <motion.div
            key="people"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={POP}
          >
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger
                data-avatar
                render={
                  <button
                    type="button"
                    aria-label={`${others.length} ${others.length === 1 ? "other person" : "other people"} here`}
                    className="-m-0.5 flex cursor-pointer items-center rounded-full p-0.5 hover:bg-secondary-hover"
                  />
                }
              >
                <span className="flex -space-x-1.5">
                  <AnimatePresence mode="popLayout">
                    {shown.map((person) => (
                      <motion.span key={person.id} layout {...FACE}>
                        <Avatar person={person} className="size-7" />
                      </motion.span>
                    ))}
                    {extra > 0 && (
                      <motion.span
                        key="extra"
                        layout
                        {...FACE}
                        aria-hidden="true"
                        className="grid size-7 place-items-center rounded-full bg-secondary text-xs font-medium ring-2 ring-background"
                      >
                        +{extra}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              </PopoverTrigger>

              <PopoverContent align="end" sideOffset={6} className="grid w-64 gap-2">
                <Text className="text-sm font-medium">In this session</Text>
                <ul className="flex flex-col gap-2">
                  {people.map((person) => {
                    const viewing = person.isYou ? null : titleOf(person.card);
                    return (
                      <li key={person.id} className="flex min-w-0 items-center gap-2">
                        <Avatar person={person} className="ring-popover" />
                        <div className="min-w-0 flex-1">
                          <Text className="truncate text-sm">
                            {person.name}
                            {person.isYou && <span className="text-muted-foreground"> (you)</span>}
                          </Text>
                          {viewing && (
                            <button
                              type="button"
                              onClick={() => {
                                openCard(person.card!);
                                setOpen(false);
                              }}
                              className="block max-w-full cursor-pointer truncate text-left text-xs text-muted-foreground hover:text-foreground hover:underline"
                            >
                              Viewing {viewing}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </PopoverContent>
            </Popover>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

const names = new Intl.ListFormat(undefined, { style: "long", type: "conjunction" });

/** Tells screen readers when people join or leave. */
export function PresenceAnnouncer() {
  const people = usePresence();
  const region = useRef<HTMLParagraphElement>(null);
  const known = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    // not sharing (or the session just ended): start fresh, announce nothing
    if (people.length === 0) {
      known.current = null;
      return;
    }

    const now = new Map(people.filter((p) => !p.isYou).map((p) => [p.id, p.name]));
    const before = known.current ?? new Map<string, string>();
    known.current = now;

    const joined = [...now].filter(([id]) => !before.has(id)).map(([, name]) => name);
    const left = [...before].filter(([id]) => !now.has(id)).map(([, name]) => name);

    const parts: string[] = [];
    if (joined.length > 0) {
      parts.push(`${names.format(joined)} joined`);
    }
    if (left.length > 0) {
      parts.push(`${names.format(left)} left`);
    }

    if (parts.length === 0 || !region.current) return;

    // a status region only speaks on a change: clear it first so a repeat is still read
    const el = region.current;
    el.textContent = "";
    requestAnimationFrame(() => {
      el.textContent = parts.join(". ");
    });
  }, [people]);

  return <p ref={region} role="status" className="sr-only" />;
}
