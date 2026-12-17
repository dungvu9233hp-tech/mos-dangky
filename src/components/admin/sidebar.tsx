"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export interface NavItem {
  href: string;
  label: string;
  badge?: number;
}

export function AdminSidebar({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Quản trị" className="flex gap-1 overflow-x-auto text-sm md:flex-col md:overflow-visible">
      {items.map((it) => {
        const active = it.href === "/admin" ? path === "/admin" : path === it.href || path.startsWith(`${it.href}/`);
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "flex items-center justify-between gap-2 rounded-[var(--radius-bk)] px-3 py-2 whitespace-nowrap",
              active ? "bg-bk-red-50 font-semibold text-bk-red" : "text-ink hover:bg-[#f0f2f5]",
            )}
          >
            {it.label}
            {it.badge ? (
              <span className="rounded-full bg-bk-red px-1.5 text-xs font-bold text-white tabular-nums">{it.badge}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
