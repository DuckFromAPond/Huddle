import type { Metadata } from "next";

export const metadata: Metadata = {
  // title: "A shared board",
  description:
    "Open the link to join. Boards are end-to-end encrypted, so this preview can't show what's inside.",
  openGraph: { title: "A shared board on Huddle" },
};

export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
