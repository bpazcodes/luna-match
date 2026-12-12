"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/ops", label: "Overview" },
  { href: "/ops/escalations", label: "Inbox" },
  { href: "/ops/audit", label: "Audit log" },
  { href: "/ops/clinicians", label: "Caseload" },
  { href: "/ops/rules", label: "Weights" },
  { href: "/ops/overrides", label: "Overrides" },
] as const;

/** Reads the URL, so the layout renders it inside <Suspense> with a static fallback. */
export function OpsNav() {
  return <OpsNavLinks pathname={usePathname()} />;
}

export function OpsNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Console" className="-mx-1 flex gap-1 overflow-x-auto">
      {LINKS.map((link) => {
        const active =
          link.href === "/ops" ? pathname === "/ops" : Boolean(pathname?.startsWith(link.href));
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
              active ? "bg-teal-800 text-paper" : "text-teal-900 hover:bg-teal-800/8",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
