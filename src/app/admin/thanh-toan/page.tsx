import Link from "next/link";
import { Suspense } from "react";
import { Card, EmptyState, Input, PageHeader, Skeleton, TableWrap } from "@/components/ui";
import { ActionForm } from "@/components/admin/action-form";
import { requireRole } from "@/lib/auth";
import { fmtDateTime, fmtMoney, fmtSessionTime } from "@/lib/format";
import { pendingPayments, unmatchedPayments } from "@/lib/queries/admin";
import { reviewPayment } from "../actions";

async function Content() {
  const v = await requireRole("admin", "/admin/thanh-toan");
  const [rows, unmatched] = await Promise.all([pendingPayments(v.claims), unmatchedPayments(v.claims)]);
  return (
    <div className="space-y-5">
      {rows.length === 0 ? (
        <EmptyState title="Không có biên lai chờ duyệt" />
      ) : (
        <ul className="space-y-3" data-testid="payment-queue">
          {rows.map((r) => (
            <li key={r.id} className="grid gap-4 rounded-[var(--radius-bk)] border border-line bg-white p-4 md:grid-cols-[180px_1fr_auto]">
              <a href={`/api/receipts/${r.payment_id}`} target="_blank" rel="noreferrer" className="block">
                {r.receipt_path?.endsWith(".pdf") ? (
                  <span className="flex h-40 items-center justify-center rounded border border-line bg-[#fafbfc] text-sm font-semibold text-bk-red">Mở biên lai PDF</span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/receipts/${r.payment_id}`} alt={`Biên lai ${r.code}`} className="h-40 w-full rounded border border-line object-cover" />
                )}
              </a>
              <div className="text-sm">
                <p className="font-semibold">
                  <Link href={`/admin/dang-ky/${r.id}`} className="font-mono text-bk-red hover:underline">{r.code}</Link> · {r.full_name}
                </p>
                <p className="text-ink-2">{r.email} · MSSV {r.student_code}</p>
                <p className="mt-1">{r.subject_name} · {fmtSessionTime(r.starts_at, r.ends_at)} · {r.venue_name}</p>
                <p className="mt-1">Số tiền cần thu: <b>{fmtMoney(r.fee)}</b> · Nội dung CK đúng: <b>MOS {r.code}</b></p>
                <p className="text-xs text-ink-2">Đăng ký lúc {fmtDateTime(r.created_at)}</p>
              </div>
              <div className="flex flex-col gap-2 md:w-64">
                <ActionForm action={reviewPayment} submitLabel="Xác nhận" size="sm">
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="decision" value="approve" />
                </ActionForm>
                <ActionForm action={reviewPayment} submitLabel="Từ chối" variant="danger" size="sm">
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="decision" value="reject" />
                  <Input name="reason" placeholder="Lý do từ chối" aria-label={`Lý do từ chối ${r.code}`} required />
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Card title={`Giao dịch ngân hàng chưa khớp (${unmatched.length})`}>
        {unmatched.length === 0 ? (
          <p className="text-sm text-ink-2">Không có. Giao dịch từ webhook không tìm thấy mã đăng ký, thiếu tiền hoặc đến sau khi hết hạn sẽ hiện ở đây.</p>
        ) : (
          <TableWrap>
            <table className="bk-table">
              <thead><tr><th>Thời gian</th><th className="num">Số tiền</th><th>Nội dung</th><th>Đăng ký</th></tr></thead>
              <tbody>
                {unmatched.map((u) => (
                  <tr key={u.id}>
                    <td className="whitespace-nowrap">{fmtDateTime(u.created_at)}</td>
                    <td className="num">{fmtMoney(u.amount)}</td>
                    <td>{u.transfer_content}</td>
                    <td>{u.registration_id ? <Link className="text-bk-red underline" href={`/admin/dang-ky/${u.registration_id}`}>{u.code}</Link> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <>
      <PageHeader title="Duyệt thanh toán" description="Đối chiếu biên lai với sao kê: đúng số tiền và nội dung chuyển khoản." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content />
      </Suspense>
    </>
  );
}
