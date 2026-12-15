import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageHeader, Select, Skeleton, TableWrap, Button } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { auditLogs } from "@/lib/queries/admin";

const ACTIONS: Record<string, string> = {
  "session.capacity": "Đổi số slot", "session.status": "Đổi trạng thái ca", "session.finalize": "Chốt danh sách",
  "session.unfinalize": "Mở khóa danh sách", "session.create": "Tạo ca thi", "session.update": "Sửa ca thi",
  "payment.approve": "Duyệt thanh toán", "payment.reject": "Từ chối thanh toán", "payment.webhook_confirm": "Ngân hàng xác nhận",
  "payment.refund": "Hoàn phí", "registration.admin_create": "Đăng ký hộ", "registration.move": "Chuyển ca",
  "registration.cancel": "Hủy đăng ký", "registration.check_in": "Check-in", "profile.admin_update": "Sửa hồ sơ",
  "role.set": "Đổi quyền", "role.bootstrap": "Cấp quyền ban đầu", "setting.update": "Đổi cấu hình",
  "subject.create": "Thêm môn", "subject.update": "Sửa môn", "venue.create": "Thêm phòng", "venue.update": "Sửa phòng",
};

function summary(before: unknown, after: unknown) {
  const b = before as Record<string, unknown> | null;
  const a = after as Record<string, unknown> | null;
  if (b && a && "capacity" in a && "capacity" in b) return `${b.capacity} → ${a.capacity}${a.bulk ? " (hàng loạt)" : ""}`;
  if (b && a && "status" in a && "status" in b && !("id" in a)) return `${b.status} → ${a.status}${a.reason ? ` · ${a.reason}` : ""}`;
  if (b && a && "role" in a) return `${b.role} → ${a.role}`;
  if (a && "reason" in a && a.reason) return String(a.reason);
  if (a && "attendance" in a) return String(a.attendance);
  return "";
}

type SP = Promise<Record<string, string | undefined>>;

async function Content({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireRole("admin", "/admin/nhat-ky");
  const page = Number(sp.page ?? 1) || 1;
  const rows = await auditLogs(v.claims, { action: sp.action, page });
  return (
    <>
      <form className="mb-3 flex gap-2">
        <Select name="action" defaultValue={sp.action ?? ""} aria-label="Loại thao tác" className="w-auto">
          <option value="">Tất cả thao tác</option>
          <option value="session.capacity">Đổi số slot</option>
          <option value="session.">Ca thi</option>
          <option value="payment.">Thanh toán</option>
          <option value="registration.">Đăng ký</option>
          <option value="role.">Quyền</option>
          <option value="setting.">Cấu hình</option>
        </Select>
        <Button type="submit" variant="secondary">Lọc</Button>
      </form>
      {rows.length === 0 ? <EmptyState title="Chưa có thao tác nào" /> : (
        <TableWrap>
          <table className="bk-table" data-testid="audit-table">
            <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(r.created_at)}</td>
                  <td>{r.actor_name || r.actor_email || "Hệ thống"}</td>
                  <td>{ACTIONS[r.action] ?? r.action}</td>
                  <td>
                    {r.entity === "session" && r.entity_id ? <Link className="text-bk-red underline" href={`/admin/ca-thi/${r.entity_id}`}>Ca thi</Link>
                      : r.entity === "registration" && r.entity_id ? <Link className="text-bk-red underline" href={`/admin/dang-ky/${r.entity_id}`}>Đăng ký</Link>
                      : `${r.entity}${r.entity_id && r.entity === "setting" ? `: ${r.entity_id}` : ""}`}
                  </td>
                  <td>{summary(r.before, r.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <nav className="mt-3 flex gap-3 text-sm">
        {page > 1 && <Link className="text-bk-red" href={`?${new URLSearchParams({ ...(sp.action ? { action: sp.action } : {}), page: String(page - 1) })}`}>← Mới hơn</Link>}
        {rows.length === 100 && <Link className="text-bk-red" href={`?${new URLSearchParams({ ...(sp.action ? { action: sp.action } : {}), page: String(page + 1) })}`}>Cũ hơn →</Link>}
      </nav>
    </>
  );
}

export default function AuditPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Nhật ký thao tác" description="Mọi thay đổi slot, trạng thái ca, thanh toán, quyền và cấu hình – không sửa/xóa được." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
