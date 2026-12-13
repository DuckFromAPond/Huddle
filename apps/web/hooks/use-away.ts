import { useEffect, useState } from "react";

const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

/** True when the tab has been hidden for `hiddenMs`, or untouched for `idleMs`. */
export function useAway({ idleMs = 5 * 60_000, hiddenMs = 30_000 } = {}) {
  const [away, setAway] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const arm = () => {
      clearTimeout(timer);
      if (document.hidden) {
        timer = setTimeout(() => setAway(true), hiddenMs);
        return;
      }
      setAway(false); // same value bails out, so frequent pointermoves don't re-render
      timer = setTimeout(() => setAway(true), idleMs);
    };

    arm();
    document.addEventListener("visibilitychange", arm);
    for (const e of ACTIVITY) {
      window.addEventListener(e, arm, { passive: true });
    }

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
      for (const e of ACTIVITY) {
        window.removeEventListener(e, arm);
      }
    };
  }, [idleMs, hiddenMs]);

  return away;
}
