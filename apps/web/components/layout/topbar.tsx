import Link from "next/link";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { SearchBar } from "@/components/layout/searchbar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { IdentityMenu } from "@/components/layout/identity-menu";

function Topbar({ className }: React.ComponentProps<"header">) {
  return (
    <header
      className={cn(
        "sticky top-0 z-20 grid h-(--topbar-height) grid-cols-[1fr_minmax(0,28rem)_1fr] items-center gap-8 border-b bg-sidebar p-2",
        className,
      )}
    >
      <div className="flex items-center">
        <SidebarTrigger className="m-1.5 max-md:hidden" />
        <MobileNav className="m-1.5 md:hidden" />
        <Link href="/projects" className="flex items-center gap-2 px-2">
          <Image src="/logo.svg" alt="" width={28} height={28} loading="eager" />
          <span className="text-base font-semibold tracking-tight">Huddle</span>
        </Link>
      </div>

      <SearchBar />

      <div className="flex items-center justify-end pr-2">
        <IdentityMenu />
      </div>
    </header>
  );
}

export { Topbar };
