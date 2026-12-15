import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Alert, Badge, Card, Input, LinkButton, PageHeader, Select, Skeleton, Textarea } from "@/components/ui";
import { ActionForm } from "@/components/admin/action-form";
import { AdminProfileForm } from "@/components/admin/admin-profile-form";
import { hasRole, requireRole } from "@/lib/auth";
import { AUDIT_ACTIONS } from "@/lib/audit-labels";
import { REG_STATUS, fmtDate, fmtDateTime, fmtMoney, fmtSessionTime } from "@/lib/format";
import { adminRegistration, adminSessions } from "@/lib/queries/admin";
import { cancelRegistration, moveRegistration, recordRefund, reviewPayment, saveNote } from "../../actions";

type Params = Promise<{ id: string }>;
const PAY_STATUS: Record<string, string> = { review: "Chờ duyệt", paid: "Đã thanh toán", rejected: "Từ chối", refunded: "Đã hoàn", unmatched: "Chưa khớp" };
const METHOD: Record<string, string> = { receipt: "Biên lai", bank_webhook: "Ngân hàng tự động", manual: "Thủ công" };

async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const v = await requireRole("staff", `/admin/dang-ky/${id}`);
  const data = await adminRegistration(v.claims, id);
  if (!data) notFound();
  const { reg: r, profile: p, payments, logs, others } = data;
  const admin = hasRole(v.profile, "admin");
  const st = REG_STATUS[r.status];
  const active = ["held", "pending_review", "confirmed"].includes(r.status);
  const locked = r.session_status === "finalized";
  const sessions = admin && active && !locked ? (await adminSessions(v.claims, "upcoming")).filter((s) => s.id !== r.session_id && ["open", "paused", "closed"].includes(s.status)) : [];

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
      <div className="space-y-5">
        <Card title={<span className="flex items-center gap-2">Đăng ký {r.code} <Badge tone={st.tone}>{st.label}</Badge></span>}>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-ink-2">Môn thi</dt><dd className="font-semibold">{r.subject_name}</dd></div>
            <div><dt className="text-ink-2">Ca thi</dt><dd className="font-semibold"><Link className="hover:text-bk-red" href={admin ? `/admin/ca-thi/${r.session_id}` : "#"}>{fmtSessionTime(r.starts_at, r.ends_at)} · {r.venue_name}</Link></dd></div>
            <div><dt className="text-ink-2">Lệ phí</dt><dd>{fmtMoney(r.fee)}</dd></div>
            <div><dt className="text-ink-2">Nguồn</dt><dd>{r.source === "waitlist" ? "Danh sách chờ" : r.source === "admin" ? "Admin đăng ký hộ" : "Thí sinh tự đăng ký"}</dd></div>
            <div><dt className="text-ink-2">Đăng ký lúc</dt><dd>{fmtDateTime(r.created_at)}</dd></div>
            {r.hold_expires_at && <div><dt className="text-ink-2">Hết hạn giữ chỗ</dt><dd>{fmtDateTime(r.hold_expires_at)}</dd></div>}
            {r.cancel_reason && <div className="sm:col-span-2"><dt className="text-ink-2">Lý do</dt><dd>{r.cancel_reason}</dd></div>}
            {r.attendance && <div><dt className="text-ink-2">Điểm danh</dt><dd>{r.attendance === "present" ? "Có mặt" : "Vắng"}</dd></div>}
          </dl>
          {locked && <div className="mt-3"><Alert tone="info">Ca thi đã chốt danh sách – không thể thay đổi đăng ký.</Alert></div>}
        </Card>

        <Card title="Thanh toán">
          {payments.length === 0 ? (
            <p className="text-sm text-ink-2">Chưa có thanh toán.</p>
          ) : (
            <ul className="space-y-3">
              {payments.map((pay) => (
                <li key={String(pay.id)} className="rounded border border-line p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{fmtMoney(Number(pay.amount))} · {METHOD[String(pay.method)]}</span>
                    <Badge tone={pay.status === "paid" ? "ok" : pay.status === "review" ? "info" : "muted"}>{PAY_STATUS[String(pay.status)]}</Badge>
                  </div>
                  <p className="text-ink-2">{pay.transfer_content} · {fmtDateTime(String(pay.created_at))}</p>
                  {pay.receipt_path && admin && (
                    <a className="font-semibold text-bk-red underline" href={`/api/receipts/${pay.id}`} target="_blank" rel="noreferrer">Xem biên lai</a>
                  )}
                  {pay.refunded_amount && <p>Đã hoàn {fmtMoney(Number(pay.refunded_amount))}{pay.reject_reason ? ` – ${pay.reject_reason}` : ""}</p>}
                  {admin && pay.status === "paid" && !active && (
                    <div className="mt-2">
                      <ActionForm action={recordRefund} submitLabel="Ghi nhận hoàn phí" variant="secondary" size="sm" inline>
                        <input type="hidden" name="payment_id" value={String(pay.id)} />
                        <Input name="amount" placeholder="Số tiền" defaultValue={String(pay.amount)} className="w-32" />
                        <Input name="note" placeholder="Ghi chú" className="w-56" />
                      </ActionForm>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {admin && ["held", "pending_review"].includes(r.status) && (
            <div className="mt-4 space-y-3 border-t border-line-soft pt-4">
              <ActionForm action={reviewPayment} submitLabel="Xác nhận đã thanh toán" size="sm" inline>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="decision" value="approve" />
              </ActionForm>
              <ActionForm action={reviewPayment} submitLabel="Từ chối" variant="danger" size="sm" inline>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="decision" value="reject" />
                <Input name="reason" placeholder="Lý do từ chối (gửi cho thí sinh)" className="max-w-sm" required />
              </ActionForm>
            </div>
          )}
        </Card>

        {admin && active && !locked && (
          <Card title="Xử lý đặc biệt">
            <div className="space-y-4">
              <ActionForm action={moveRegistration} submitLabel="Chuyển ca" variant="secondary" size="sm" inline>
                <input type="hidden" name="id" value={r.id} />
                <Select name="session_id" aria-label="Ca thi mới" className="max-w-md" required defaultValue="">
                  <option value="" disabled>Chọn ca thi mới…</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.capacity - s.seats_taken <= 0}>
                      {fmtSessionTime(s.starts_at, s.ends_at)} · {s.venue_name} · còn {s.capacity - s.seats_taken}
                    </option>
                  ))}
                </Select>
              </ActionForm>
              <ActionForm action={cancelRegistration} submitLabel="Hủy đăng ký" variant="danger" size="sm" inline>
                <input type="hidden" name="id" value={r.id} />
                <Input name="reason" placeholder="Lý do hủy (gửi cho thí sinh)" className="max-w-sm" required />
              </ActionForm>
            </div>
          </Card>
        )}

        {admin && (
          <Card title="Ghi chú nội bộ">
            <ActionForm action={saveNote} submitLabel="Lưu ghi chú" variant="secondary" size="sm">
              <input type="hidden" name="id" value={r.id} />
              <Textarea name="note" defaultValue={r.admin_note ?? ""} rows={2} aria-label="Ghi chú" />
            </ActionForm>
          </Card>
        )}

        {logs.length > 0 && (
          <Card title="Lịch sử thao tác">
            <ul className="space-y-1 text-sm">
              {logs.map((l) => <li key={l.id}><span className="text-ink-2">{fmtDateTime(l.created_at)}</span> · {AUDIT_ACTIONS[l.action] ?? l.action} · {l.actor_email ?? "hệ thống"}</li>)}
            </ul>
          </Card>
        )}
      </div>

      <aside className="space-y-5">
        <Card title="Thí sinh">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-ink-2">Họ và tên</dt><dd className="font-semibold">{p.full_name}</dd></div>
            <div><dt className="text-ink-2">Ngày sinh</dt><dd>{fmtDate(p.dob)}</dd></div>
            <div><dt className="text-ink-2">{p.id_type === "passport" ? "Hộ chiếu" : "CCCD"}</dt><dd className="font-semibold tabular-nums">{admin ? p.id_number : `••••${String(p.id_number ?? "").slice(-4)}`}</dd></div>
            <div><dt className="text-ink-2">Email</dt><dd>{p.email}</dd></div>
            <div><dt className="text-ink-2">SĐT</dt><dd>{p.phone}</dd></div>
            <div><dt className="text-ink-2">MSSV · Lớp</dt><dd>{p.student_code} {p.class_name && `· ${p.class_name}`}</dd></div>
          </dl>
          {admin && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-bk-red">Sửa hồ sơ thí sinh</summary>
              <div className="mt-3"><AdminProfileForm profile={p} /></div>
            </details>
          )}
        </Card>
        {others.length > 0 && (
          <Card title="Đăng ký khác của thí sinh">
            <ul className="space-y-1 text-sm">
              {others.map((o) => (
                <li key={o.id}><Link className="text-bk-red hover:underline" href={`/admin/dang-ky/${o.id}`}>{o.code}</Link> · {o.subject_name} · {REG_STATUS[o.status].label}</li>
              ))}
            </ul>
          </Card>
        )}
      </aside>
    </div>
  );
}

export default function AdminRegistrationPage({ params }: { params: Params }) {
  return (
    <>
      <PageHeader title="Chi tiết đăng ký" actions={<LinkButton href="/admin/dang-ky" variant="secondary">← Danh sách</LinkButton>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content params={params} />
      </Suspense>
    </>
  );
}
