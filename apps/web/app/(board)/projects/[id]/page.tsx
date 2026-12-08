"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { useParams } from "next/navigation";
import { useOpenProject } from "@/hooks/use-open-project";
import { ProjectProvider } from "@/context/proj-context";
import { Board } from "@/components/board/board";
import { Heading, Muted } from "@/components/ui/typography";
import { Loader2 } from "lucide-react";
import { BoardTopbar } from "@/components/board/board-topbar";
import { cn } from "@/lib/utils";
import { usePreferences } from "@/hooks/use-preferences";
import { SyncSessionProvider } from "@/context/sync-context";
import type { OpenProjectState } from "@/hooks/use-open-project";

type ErrorStatus = Exclude<OpenProjectState["status"], "loading" | "joining" | "ready">;

const ERRORS = {
  "not-found": {
    title: "This project isn't on this device",
    body: "It may have been deleted here. If someone shared it with you, ask them for the invite link.",
    retry: false,
  },
  "session-not-found": {
    title: "This session has ended",
    body: "Nobody is sharing this project right now. Ask for a new invite link once they start sharing again.",
    retry: false,
  },
  unreachable: {
    title: "Couldn't reach the session",
    body: "The connection timed out. Check your internet connection and try again.",
    retry: true,
  },
  error: {
    title: "Couldn't open this project",
    body: "Your browser may be blocking storage, for example in a private window.",
    retry: true,
  },
} satisfies Record<ErrorStatus, { title: string; body: string; retry: boolean }>;

export default function BoardPage() {
  const { id } = useParams<{ id: string }>();
  const state = useOpenProject(id);
  const prefs = usePreferences();

  if (state.status === "loading" || state.status === "joining") {
    return (
      <div
        role="status"
        className="grid min-h-svh place-items-center animate-in fade-in duration-300 delay-300 fill-mode-both"
      >
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="size-8 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <p className="text-base">
            {state.status === "joining" ? "Joining session…" : "Opening project…"}
          </p>
        </div>
      </div>
    );
  }

  if (state.status !== "ready") {
    const { title, body, retry } = ERRORS[state.status];

    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="grid min-h-svh place-content-center justify-items-center gap-3 p-6 text-center focus:outline-none"
      >
        <Heading as="h1">{title}</Heading>
        <Muted className="max-w-sm">{body}</Muted>

        <div className="flex gap-2 pt-4">
          {retry && <Button onClick={() => location.reload()}>Try again</Button>}
          <Link
            href="/projects"
            className={buttonVariants({ variant: retry ? "secondary" : "default" })}
          >
            Back to your projects
          </Link>
        </div>
      </main>
    );
  }

  return (
    <ProjectProvider value={state.project}>
      <SyncSessionProvider autoStart={state.joinSession}>
        <div
          className={cn(
            "flex h-svh flex-col",
            prefs.dotBackground &&
              "bg-[radial-gradient(var(--color-border)_1px,transparent_0)] bg-size-[18px_18px]",
          )}
        >
          <BoardTopbar />
          <main
            id="main-content"
            tabIndex={-1}
            className="flex min-h-0 flex-1 flex-col focus:outline-none"
          >
            <Board />
          </main>
        </div>
      </SyncSessionProvider>
    </ProjectProvider>
  );
}
