import Link from "next/link";
import { Suspense } from "react";
import { Button, EmptyState, Input, LinkButton, PageHeader, Select, Skeleton } from "@/components/ui";
import { RegTable } from "@/components/admin/reg-table";
import { hasRole, requireRole } from "@/lib/auth";
import { REG_STATUS } from "@/lib/format";
import { adminRegistrations } from "@/lib/queries/admin";

type SP = Promise<Record<string, string | undefined>>;

async function Content({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireRole("staff", "/admin/dang-ky");
  const page = Number(sp.page ?? 1) || 1;
  const { rows, total } = await adminRegistrations(v.claims, { q: sp.q, status: sp.status ?? "active", session: sp.session, page });
  const pages = Math.max(1, Math.ceil(total / 50));
  const qs = (p: number) => `?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), status: sp.status ?? "active", ...(sp.session ? { session: sp.session } : {}), page: String(p) })}`;
  return (
    <>
      <form className="mb-4 flex flex-wrap items-end gap-2 rounded-[var(--radius-bk)] border border-line bg-white p-3" role="search">
        <Input name="q" defaultValue={sp.q} placeholder="Tên, email, MSSV, CCCD, SĐT hoặc mã đăng ký" aria-label="Tìm kiếm" className="min-w-64 flex-1" />
        <Select name="status" defaultValue={sp.status ?? "active"} aria-label="Trạng thái" className="w-auto">
          <option value="active">Đang hiệu lực</option>
          <option value="">Tất cả</option>
          {Object.entries(REG_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </Select>
        {sp.session && <input type="hidden" name="session" value={sp.session} />}
        <Button type="submit">Tìm</Button>
        {hasRole(v.profile, "admin") && <LinkButton href="/admin/dang-ky/moi" variant="secondary">+ Đăng ký hộ</LinkButton>}
      </form>
      <p className="mb-2 text-sm text-ink-2">{total} đăng ký</p>
      {rows.length ? <RegTable rows={rows} /> : <EmptyState title="Không có kết quả" />}
      {pages > 1 && (
        <nav className="mt-3 flex items-center gap-3 text-sm">
          {page > 1 && <Link className="text-bk-red" href={qs(page - 1)}>← Trước</Link>}
          <span>Trang {page}/{pages}</span>
          {page < pages && <Link className="text-bk-red" href={qs(page + 1)}>Sau →</Link>}
        </nav>
      )}
    </>
  );
}

export default function RegistrationsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Đăng ký" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
