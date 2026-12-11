"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";

const SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;

/** Text that slides in from the right and pushes the previous text out to the left. */
export function SlideText({ text }: { text: string }) {
  const sizer = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number>();
  const reduce = useReducedMotion() ?? false;

  // the hidden copy of the current text gives the target width (and follows font loading)
  useEffect(() => {
    const el = sizer.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.borderBoxSize[0].inlineSize));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <motion.span
      initial={false}
      animate={{ width }}
      transition={reduce ? { duration: 0 } : SPRING}
      className="relative inline-block overflow-hidden whitespace-nowrap align-bottom"
    >
      <span ref={sizer} className="invisible inline-block">
        {text}
      </span>
      <AnimatePresence initial={false}>
        <Slide key={text} reduce={reduce}>
          {text}
        </Slide>
      </AnimatePresence>
    </motion.span>
  );
}

function Slide({ children, reduce }: { children: string; reduce: boolean }) {
  // the outgoing copy stays visible while it animates out: hide it from screen readers
  const present = useIsPresent();
  const offset = (x: string) => (reduce ? { opacity: 0 } : { x, opacity: 0 });

  return (
    <motion.span
      aria-hidden={!present}
      className="absolute inset-0"
      initial={offset("100%")}
      animate={{ x: 0, opacity: 1 }}
      exit={offset("-100%")}
      transition={SPRING}
    >
      {children}
    </motion.span>
  );
}
