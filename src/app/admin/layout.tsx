import Link from "next/link";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand";
import { AdminSidebar, type NavItem } from "@/components/admin/sidebar";
import { Toaster } from "@/components/admin/toaster";
import { Skeleton } from "@/components/ui";
import { hasRole, requireRole } from "@/lib/auth";
import { withUser } from "@/lib/db";

async function Shell({ children }: { children: React.ReactNode }) {
  const v = await requireRole("staff");
  const [{ reviewing }] = await withUser(
    v.claims,
    (tx) => tx`select count(*)::int as reviewing from registrations where status = 'pending_review'`,
  );
  const admin = hasRole(v.profile, "admin");
  const items: NavItem[] = [
    { href: "/admin", label: "Tổng quan" },
    ...(admin ? [{ href: "/admin/ca-thi", label: "Ca thi & Slot" }] : []),
    { href: "/admin/dang-ky", label: "Đăng ký" },
    ...(admin
      ? [
          { href: "/admin/thanh-toan", label: "Duyệt thanh toán", badge: reviewing },
          { href: "/admin/cho", label: "Danh sách chờ" },
        ]
      : []),
    { href: "/admin/check-in", label: "Check-in" },
    ...(admin
      ? [
          { href: "/admin/tai-khoan-thi-sinh", label: "Tài khoản thí sinh" },
          { href: "/admin/danh-muc", label: "Môn thi & phòng" },
          { href: "/admin/nhat-ky", label: "Nhật ký" },
          { href: "/admin/cau-hinh", label: "Cấu hình" },
        ]
      : []),
    ...(hasRole(v.profile, "super_admin") ? [{ href: "/admin/tai-khoan", label: "Tài khoản quản trị" }] : []),
  ];
  return (
    <div className="mx-auto grid max-w-[1400px] gap-5 px-4 py-5 md:grid-cols-[210px_1fr]">
      <aside className="md:sticky md:top-4 md:self-start">
        <p className="mb-2 hidden px-3 text-xs text-ink-2 md:block">
          {v.profile.full_name || v.profile.email}
          <br />
          <span className="font-semibold">
            {v.profile.role === "super_admin" ? "Quản trị cấp cao" : v.profile.role === "admin" ? "Quản trị viên" : "Cộng tác viên"}
          </span>
        </p>
        <AdminSidebar items={items} />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-bk-red text-white">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/admin" className="flex items-center gap-3">
            <BrandMark className="h-8 w-8" />
            <span className="font-bold">Quản trị · Đăng ký thi MOS</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="hover:underline">Trang thí sinh</Link>
            <form action="/auth/dang-xuat" method="post">
              <button className="rounded-[var(--radius-bk)] border border-white/70 px-3 py-1 font-semibold hover:bg-white/10">Đăng xuất</button>
            </form>
          </div>
        </div>
      </header>
      <Suspense fallback={<div className="mx-auto max-w-[1400px] p-5"><Skeleton className="h-96" /></div>}>
        <Shell>{children}</Shell>
      </Suspense>
      <Toaster />
    </div>
  );
}
