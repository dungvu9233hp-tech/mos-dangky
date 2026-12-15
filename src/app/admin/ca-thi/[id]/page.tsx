import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Alert, Badge, Card, EmptyState, Input, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { ActionForm } from "@/components/admin/action-form";
import { CapacityEditor } from "@/components/admin/capacity-editor";
import { RegTable } from "@/components/admin/reg-table";
import { hasRole, requireRole } from "@/lib/auth";
import { SESSION_STATUS, fmtDateTime, fmtMoney, fmtSessionTime } from "@/lib/format";
import { adminRegistrations, adminSession } from "@/lib/queries/admin";
import { setSessionStatus } from "../../actions";

type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | undefined>>;

function StatusButton({ id, status, label, variant = "secondary" }: { id: string; status: string; label: string; variant?: "primary" | "secondary" | "danger" }) {
  return (
    <ActionForm action={setSessionStatus} submitLabel={label} variant={variant} size="sm" inline>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
    </ActionForm>
  );
}

async function Content({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireRole("admin", `/admin/ca-thi/${id}`);
  const s = await adminSession(v.claims, id);
  if (!s) notFound();
  const { rows } = await adminRegistrations(v.claims, { session: id, status: sp.all ? undefined : "active" });
  const st = SESSION_STATUS[s.status];
  const pending = s.held + s.reviewing;

  return (
    <div className="space-y-5">
      {sp.saved && <Alert tone="ok">Đã lưu ca thi.</Alert>}
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Card title={<span className="flex items-center gap-2">Thông tin ca thi <Badge tone={st.tone}>{st.label}</Badge></span>}
          actions={!["finalized", "cancelled"].includes(s.status) && <LinkButton href={`/admin/ca-thi/${s.id}/sua`} variant="ghost" size="sm">Sửa</LinkButton>}>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2"><dt className="text-ink-2">Thời gian</dt><dd className="font-semibold">{fmtSessionTime(s.starts_at, s.ends_at)}</dd></div>
            <div><dt className="text-ink-2">Phòng</dt><dd className="font-semibold">{s.venue_name}{s.building && ` · ${s.building}`} (tối đa {s.max_capacity})</dd></div>
            <div><dt className="text-ink-2">Lệ phí</dt><dd className="font-semibold">{s.fee != null ? fmtMoney(s.fee) : "Theo môn"}</dd></div>
            <div><dt className="text-ink-2">Mở đăng ký</dt><dd>{fmtDateTime(s.reg_opens_at)}</dd></div>
            <div><dt className="text-ink-2">Đóng đăng ký</dt><dd>{fmtDateTime(s.reg_closes_at)}</dd></div>
            <div className="col-span-2"><dt className="text-ink-2">Môn thi</dt><dd>{s.subjects.map((x) => x.name).join(", ")}</dd></div>
            {s.finalized_at && <div className="col-span-2"><dt className="text-ink-2">Chốt danh sách lúc</dt><dd>{fmtDateTime(s.finalized_at)}</dd></div>}
          </dl>
        </Card>

        <Card title="Slot">
          <div className="flex flex-wrap items-start gap-6">
            <div>
              <p className="mb-1 text-sm text-ink-2">Tổng slot</p>
              <CapacityEditor id={s.id} capacity={s.capacity} version={s.version} taken={s.seats_taken} maxCapacity={s.max_capacity} locked={["finalized", "cancelled"].includes(s.status)} />
            </div>
            <dl className="grid grid-cols-3 gap-x-6 gap-y-2 text-sm">
              <div><dt className="text-ink-2">Xác nhận</dt><dd className="text-lg font-bold">{s.confirmed}</dd></div>
              <div><dt className="text-ink-2">Chờ duyệt</dt><dd className="text-lg font-bold">{s.reviewing}</dd></div>
              <div><dt className="text-ink-2">Giữ chỗ</dt><dd className="text-lg font-bold">{s.held}</dd></div>
              <div><dt className="text-ink-2">Còn trống</dt><dd className="text-lg font-bold">{s.capacity - s.seats_taken}</dd></div>
              <div><dt className="text-ink-2">Hàng chờ</dt><dd className="text-lg font-bold">{s.waiting}</dd></div>
            </dl>
          </div>
        </Card>
      </div>

      <Card title="Thao tác">
        <div className="flex flex-wrap items-start gap-2">
          {s.status === "draft" && <StatusButton id={s.id} status="open" label="Mở đăng ký" variant="primary" />}
          {s.status === "open" && <StatusButton id={s.id} status="paused" label="Tạm khóa" />}
          {s.status === "paused" && <StatusButton id={s.id} status="open" label="Mở lại" variant="primary" />}
          {["open", "paused"].includes(s.status) && <StatusButton id={s.id} status="closed" label="Đóng đăng ký" />}
          {s.status === "closed" && <StatusButton id={s.id} status="open" label="Mở lại đăng ký" />}
          <LinkButton href={`/admin/ca-thi/moi?from=${s.id}`} variant="secondary" size="sm">Nhân bản ca</LinkButton>
          <LinkButton href={`/api/export?session=${s.id}`} variant="secondary" size="sm" prefetch={false}>Xuất Excel (đã xác nhận)</LinkButton>
        </div>

        {["open", "paused", "closed"].includes(s.status) && (
          <div className="mt-4 rounded-[var(--radius-bk)] border border-info/30 bg-info-50 p-3">
            <p className="text-sm font-semibold">Chốt danh sách gửi IIG</p>
            <p className="mb-2 text-sm text-ink">
              Sau khi chốt, mọi đăng ký trong ca bị khóa (kể cả admin). {pending > 0 && <b>Còn {pending} đăng ký giữ chỗ/chờ duyệt cần xử lý trước.</b>}
            </p>
            <StatusButton id={s.id} status="finalized" label="Chốt danh sách" variant="primary" />
          </div>
        )}

        {s.status === "finalized" && hasRole(v.profile, "super_admin") && (
          <div className="mt-4 rounded-[var(--radius-bk)] border border-warn/30 bg-warn-50 p-3">
            <p className="mb-2 text-sm font-semibold">Mở khóa danh sách (chỉ quản trị cấp cao)</p>
            <ActionForm action={setSessionStatus} submitLabel="Mở khóa" variant="secondary" size="sm" inline>
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="status" value="unfinalize" />
              <Input name="reason" placeholder="Lý do (vd. IIG yêu cầu sửa danh sách)" className="max-w-sm" required />
            </ActionForm>
          </div>
        )}

        {!["finalized", "cancelled"].includes(s.status) && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-danger">Hủy ca thi…</summary>
            <div className="mt-2 rounded-[var(--radius-bk)] border border-danger/30 bg-danger-50 p-3">
              <p className="mb-2 text-sm">Mọi đăng ký còn hiệu lực sẽ bị hủy và thí sinh nhận email kèm lý do.</p>
              <ActionForm action={setSessionStatus} submitLabel="Hủy ca thi" variant="danger" size="sm" inline>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="status" value="cancelled" />
                <Input name="reason" placeholder="Lý do hủy" className="max-w-sm" required />
              </ActionForm>
            </div>
          </details>
        )}
      </Card>

      <Card
        title={`Thí sinh (${rows.length})`}
        actions={<LinkButton href={sp.all ? `/admin/ca-thi/${s.id}` : `/admin/ca-thi/${s.id}?all=1`} variant="ghost" size="sm">{sp.all ? "Chỉ đăng ký hiệu lực" : "Hiện cả đã hủy/hết hạn"}</LinkButton>}
      >
        {rows.length ? <RegTable rows={rows} showSession={false} /> : <EmptyState title="Chưa có thí sinh" />}
      </Card>
    </div>
  );
}

export default function SessionDetailPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <>
      <PageHeader title="Chi tiết ca thi" actions={<LinkButton href="/admin/ca-thi" variant="secondary">← Ca thi & Slot</LinkButton>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
