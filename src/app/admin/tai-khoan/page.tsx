import { Suspense } from "react";
import { Card, Field, Input, PageHeader, Select, Skeleton, TableWrap } from "@/components/ui";
import { ActionForm } from "@/components/admin/action-form";
import { requireRole } from "@/lib/auth";
import { ROLE_LABEL, fmtDate } from "@/lib/format";
import { staffAccounts } from "@/lib/queries/admin";
import { setRole } from "../actions";

async function Content() {
  const v = await requireRole("super_admin", "/admin/tai-khoan");
  const rows = await staffAccounts(v.claims);
  return (
    <div className="space-y-5">
      <Card title="Cấp hoặc thu hồi quyền">
        <p className="mb-3 text-sm text-ink-2">Người được cấp quyền cần đăng nhập hệ thống ít nhất một lần. Chọn “Thí sinh” để thu hồi.</p>
        <ActionForm action={setRole} submitLabel="Cập nhật quyền" inline>
          <Field label="Email" htmlFor="role-email"><Input id="role-email" name="email" type="email" required className="min-w-72" /></Field>
          <Field label="Vai trò" htmlFor="role-role">
            <Select id="role-role" name="role" defaultValue="staff">
              {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
        </ActionForm>
      </Card>
      <Card title="Tài khoản quản trị hiện có">
        <TableWrap>
          <table className="bk-table">
            <thead><tr><th>Email</th><th>Họ tên</th><th>Vai trò</th><th>Từ ngày</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}><td>{r.email}</td><td>{r.full_name}</td><td>{ROLE_LABEL[r.role]}</td><td>{fmtDate(r.created_at)}</td></tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
        <ul className="mt-3 space-y-1 text-xs text-ink-2">
          <li><b>Cộng tác viên</b>: xem đăng ký, check-in ngày thi.</li>
          <li><b>Quản trị viên</b>: ca thi, slot, duyệt thanh toán, chốt danh sách, xuất Excel, danh mục, cấu hình nội dung.</li>
          <li><b>Quản trị cấp cao</b>: thêm quyền tài khoản, vượt sức chứa phòng, mở khóa danh sách đã chốt, cấu hình hệ thống.</li>
        </ul>
      </Card>
    </div>
  );
}

export default function AccountsPage() {
  return (
    <>
      <PageHeader title="Tài khoản quản trị" />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Content />
      </Suspense>
    </>
  );
}
