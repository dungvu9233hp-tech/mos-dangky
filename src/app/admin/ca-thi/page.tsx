import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { SessionsTable } from "@/components/admin/sessions-table";
import { requireRole } from "@/lib/auth";
import { adminSessions } from "@/lib/queries/admin";

type SP = Promise<Record<string, string | undefined>>;

async function Content({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireRole("admin", "/admin/ca-thi");
  const scope = sp.scope === "past" ? "past" : sp.scope === "all" ? "all" : "upcoming";
  const rows = await adminSessions(v.claims, scope);
  const tabs = [
    { k: "upcoming", label: "Sắp tới" },
    { k: "past", label: "Đã qua" },
    { k: "all", label: "Tất cả" },
  ];
  return (
    <>
      <div className="mb-3 flex gap-1 text-sm">
        {tabs.map((t) => (
          <Link
            key={t.k}
            href={`/admin/ca-thi?scope=${t.k}`}
            className={`rounded-full px-3 py-1 ${scope === t.k ? "bg-ink text-white" : "bg-white text-ink-2 border border-line"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      {rows.length ? <SessionsTable rows={rows} /> : <EmptyState title="Không có ca thi">Tạo ca thi mới để mở đăng ký.</EmptyState>}
      <p className="mt-3 text-xs text-ink-2">
        Mẹo: sửa ô “Tổng slot” rồi nhấn Enter, hoặc dùng nút −1/+1/+5. Không giảm được xuống dưới số chỗ đang có người giữ hoặc đã
        xác nhận. Chọn nhiều ca để chỉnh hàng loạt. Ca đã chốt danh sách bị khóa.
      </p>
    </>
  );
}

export default function SessionsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Ca thi & Slot" actions={<LinkButton href="/admin/ca-thi/moi">+ Tạo ca thi</LinkButton>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
