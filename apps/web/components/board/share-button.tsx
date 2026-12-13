"use client";

import { useEffect, useState } from "react";
import { Check, Download, Link as LinkIcon, Lock, Play, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Text, Heading } from "@/components/ui/typography";
import { useCanEdit } from "@/context/proj-context";
import { useSyncSession } from "@/context/sync-context";
import type { SyncStatus } from "@/lib/sync/provider";
import { SlideText } from "@/components/board/status-text";
import { IconSwap } from "@/components/ui/icon-swap";
import { cn } from "@/lib/utils";

const LABELS: Record<SyncStatus, string> = {
  connecting: "Connecting…",
  synced: "Live",
  offline: "Reconnecting…",
  "too-large": "Can't share",
};

const DOT: Record<SyncStatus, string> = {
  connecting: "bg-muted-foreground animate-pulse motion-reduce:animate-none",
  synced: "bg-primary",
  offline: "bg-highlight-text animate-pulse motion-reduce:animate-none",
  "too-large": "bg-destructive",
};

const TEXT: Record<SyncStatus, string> = {
  connecting: "text-muted-foreground",
  synced: "text-primary",
  offline: "text-highlight-text",
  "too-large": "text-destructive",
};

/** "Offline" when the browser has no network; otherwise the provider's status. */
function statusLabel(status: SyncStatus, online: boolean) {
  return status === "offline" && !online ? "Offline" : LABELS[status];
}

/** `onExport` is the existing export action, passed in so it stays in one place. */
export function ShareButton({ onExport }: { onExport: () => void }) {
  const { status, online, start, stop } = useSyncSession();
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            size="sm"
            className={cn(
              "justify-center",
              status === "offline" &&
                "bg-highlight/25 text-highlight-text hover:bg-highlight/50 dark:bg-highlight/25 dark:hover:bg-highlight/40",
              status === "too-large" &&
                "bg-destructive/10 text-destructive hover:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30",
            )}
          />
        }
      >
        {status && (
          <span
            className={cn(
              "size-2 rounded-full bg-current transition-colors",
              (status === "connecting" || status === "offline") &&
                "animate-pulse motion-reduce:animate-none",
            )}
            aria-hidden="true"
          />
        )}
        <SlideText text={status ? statusLabel(status, online) : "Share"} />
      </DialogTrigger>
      <DialogContent className="flex flex-col gap-6 p-8 sm:max-w-md">
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-4">
            <DialogTitle className="text-base leading-none font-semibold">Live session</DialogTitle>
            {status && <StatusDot status={status} online={online} />}
          </div>
          <Text className="text-sm text-muted-foreground">
            Edit together in real time with anyone who has the link
          </Text>
          {status === "too-large" ? (
            <div className="flex flex-col gap-2">
              <Text className="text-sm text-destructive">
                This project is too big to share live. Export a copy and send the file instead.
              </Text>
              <Button variant="destructive" className="self-start" onClick={stop}>
                <Square aria-hidden="true" />
                Stop session
              </Button>
            </div>
          ) : status ? (
            <InviteLink onStop={stop} />
          ) : (
            <Button className="self-start" disabled={!canEdit} onClick={start}>
              <Play aria-hidden="true" />
              Start session
            </Button>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <Heading as="h3" className="text-base font-semibold">
            Export a copy
          </Heading>
          <Text className="text-sm text-muted-foreground">
            Download a file for import. Changes won&apos;t sync.
          </Text>
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => {
              onExport();
              setOpen(false);
            }}
          >
            <Download aria-hidden="true" />
            Export file
          </Button>
        </section>
      </DialogContent>
    </Dialog>
  );
}

function StatusDot({ status, online }: { status: SyncStatus; online: boolean }) {
  return (
    <span className={`flex items-center gap-1.5 text-xs ${TEXT[status]}`} role="status">
      <span className={`size-2 rounded-full ${DOT[status]}`} aria-hidden="true" />
      {statusLabel(status, online)}
    </span>
  );
}

function InviteLink({ onStop }: { onStop: () => void }) {
  const { link, resetLink } = useSyncSession();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // clipboard blocked: the field is still selectable by hand
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          readOnly
          value={link ?? ""}
          aria-label="Invite link"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm"
        />
        <Button variant="secondary" onClick={copy}>
          <IconSwap from={LinkIcon} to={Check} swapped={copied} rotate={false} />
          <SlideText text={copied ? "Copied" : "Copy link"} />
        </Button>
      </div>

      <div className="flex flex-col gap-0.5">
        <Text className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3 shrink-0" aria-hidden="true" />
          End-to-end encrypted. The server can&apos;t read it.
        </Text>
        <Text className="text-xs text-muted-foreground">
          This link works every time this project is shared. Stopping only disconnects you.
        </Text>
      </div>
      <div className="flex gap-2">
        <Button
          variant="ghost"
          className="text-destructive hover:bg-destructive/20 hover:text-destructive focus-visible:outline-destructive dark:hover:bg-destructive/30"
          onClick={onStop}
        >
          <Square aria-hidden="true" />
          Stop session
        </Button>
        <Button variant="ghost" onClick={resetLink}>
          <RotateCcw aria-hidden="true" />
          Reset link
        </Button>
      </div>
    </div>
  );
}
