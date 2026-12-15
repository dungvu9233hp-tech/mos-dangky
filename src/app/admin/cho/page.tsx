import { Suspense } from "react";
import { Badge, EmptyState, PageHeader, Skeleton, TableWrap } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { fmtDateTime, fmtSessionTime } from "@/lib/format";
import { waitlistOverview } from "@/lib/queries/admin";

async function Content() {
  const v = await requireRole("admin", "/admin/cho");
  const rows = await waitlistOverview(v.claims);
  if (!rows.length) return <EmptyState title="Không có ai trong danh sách chờ" />;
  return (
    <TableWrap>
      <table className="bk-table">
        <thead><tr><th>Ca thi</th><th>#</th><th>Thí sinh</th><th>Môn</th><th>Vào hàng chờ</th><th>Trạng thái</th></tr></thead>
        <tbody>
          {rows.map((w) => (
            <tr key={w.id}>
              <td className="whitespace-nowrap">{fmtSessionTime(w.starts_at, w.ends_at)}<span className="block text-xs text-ink-2">{w.venue_name} · {w.seats_taken}/{w.capacity}</span></td>
              <td className="num">{w.status === "waiting" ? w.position : "—"}</td>
              <td>{w.full_name}<span className="block text-xs text-ink-2">{w.email}</span></td>
              <td>{w.subject_name}</td>
              <td className="whitespace-nowrap">{fmtDateTime(w.created_at)}</td>
              <td>{w.status === "invited" ? <Badge tone="warn">Đã mời {w.invited_at && fmtDateTime(w.invited_at)}</Badge> : <Badge tone="info">Đang chờ</Badge>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

export default function WaitlistPage() {
  return (
    <>
      <PageHeader title="Danh sách chờ" description="Khi có chỗ trống (người hủy, hết hạn, tăng slot), hệ thống tự giữ chỗ cho người đầu hàng chờ và gửi email." />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Content />
      </Suspense>
    </>
  );
}
