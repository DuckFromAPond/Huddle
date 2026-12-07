// Share dialog. Not sharing: two option cards (live session / export).
// In a session: invite link + quieter actions. People list comes with presence.

"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, ChevronRight, Download, Link as LinkIcon, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useCanEdit } from "@/context/proj-context";
import { useSyncSession } from "@/context/sync-context";
import type { SyncStatus } from "@/lib/sync/provider";

const LABELS: Record<SyncStatus, string> = {
  connecting: "Connecting…",
  synced: "Live",
  offline: "Reconnecting…",
};

/** `onExport` is the existing export action, passed in so it stays in one place. */
export function ShareButton({ onExport }: { onExport: () => void }) {
  const { status, start, stop } = useSyncSession();
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);

  const run = (action: () => void) => () => {
    action();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant={status ? "secondary" : "default"} />}>
        {status ? LABELS[status] : "Share"}
      </DialogTrigger>

      <DialogContent>
        {status ? (
          <SessionPanel status={status} onStop={run(stop)} onExport={run(onExport)} />
        ) : (
          <ChoosePanel canStart={canEdit} onStart={start} onExport={run(onExport)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Not sharing yet: two option cards. Starting keeps the dialog open so the link shows next. */
function ChoosePanel(props: { canStart: boolean; onStart: () => void; onExport: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <DialogTitle className="text-base font-semibold">Share project</DialogTitle>

      <div className="grid gap-3 sm:grid-cols-2">
        <OptionCard
          icon={<Play aria-hidden="true" />}
          title="Live session"
          description="Edit together in real time with anyone who has the link."
          disabled={!props.canStart}
          onClick={props.onStart}
        />
        <OptionCard
          icon={<Download aria-hidden="true" />}
          title="Export a copy"
          description="A file someone can import as their own project. Changes won't sync."
          onClick={props.onExport}
        />
      </div>
    </div>
  );
}

function OptionCard(props: {
  icon: ReactNode;
  title: string;
  description: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex flex-col items-start gap-2 rounded-xl bg-card p-4 text-left shadow-sm ring-1 ring-border transition-[translate,box-shadow] hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-4">
        {props.icon}
      </span>
      <span className="text-sm font-medium">{props.title}</span>
      <span className="text-sm text-muted-foreground">{props.description}</span>
    </button>
  );
}

/** In a session: the link to invite people, then quieter actions. */
function SessionPanel(props: { status: SyncStatus; onStop: () => void; onExport: () => void }) {
  // the invite link will carry the encryption key in the #fragment (step 5); for now it's the page URL
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => setLink(window.location.href), []);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // clipboard blocked: the field is still selectable by hand
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <DialogTitle className="text-base font-semibold">Live session</DialogTitle>
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground" role="status">
          <span
            className={`size-2 rounded-full ${props.status === "synced" ? "bg-primary" : "bg-highlight"}`}
            aria-hidden="true"
          />
          {LABELS[props.status]}
        </span>
      </div>

      <div className="flex gap-2">
        <input
          readOnly
          value={link}
          aria-label="Invite link"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button onClick={copy}>
          {copied ? <Check aria-hidden="true" /> : <LinkIcon aria-hidden="true" />}
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Anyone with the link can edit while the session is live. Leaving keeps your copy; the
        session ends 15 minutes after everyone leaves.
      </p>

      <div className="-mx-2 flex flex-col border-t pt-2">
        <Button variant="ghost" className="justify-between" onClick={props.onExport}>
          <span className="flex items-center gap-2">
            <Download aria-hidden="true" />
            Export a copy
          </span>
          <ChevronRight aria-hidden="true" />
        </Button>
        <Button variant="ghost" className="justify-start text-destructive" onClick={props.onStop}>
          <Square aria-hidden="true" />
          Stop session
        </Button>
      </div>
    </div>
  );
}
