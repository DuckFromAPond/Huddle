import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON = "size-4 transition-[opacity,rotate,scale] duration-200 ease-out";

/** Crossfades between two icons. Decorative: the button around it carries the label. */
export function IconSwap({
  from: From,
  to: To,
  swapped,
  rotate = true,
  className,
}: {
  from: LucideIcon;
  to: LucideIcon;
  swapped: boolean;
  /** Turn the icons as they swap (suits Menu → X; a plain fade suits Link → Check). */
  rotate?: boolean;
  className?: string;
}) {
  const hidden = (turn: string) =>
    cn("opacity-0 motion-safe:scale-50", rotate && `motion-safe:${turn}`);

  return (
    // both icons share one grid cell, so the button needs no positioning
    <span className="inline-grid *:col-start-1 *:row-start-1">
      <From aria-hidden="true" className={cn(ICON, swapped && hidden("rotate-90"), className)} />
      <To aria-hidden="true" className={cn(ICON, !swapped && hidden("-rotate-90"), className)} />
    </span>
  );
}
