import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Alert, Badge, Card, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { CancelHoldButton, CopyButton, Countdown, ReceiptForm } from "@/components/candidate-widgets";
import { requireViewer } from "@/lib/auth";
import { REG_STATUS, fmtDateTime, fmtMoney, fmtSessionTime } from "@/lib/format";
import { myRegistration } from "@/lib/queries/candidate";
import { getSettings } from "@/lib/queries/settings";
import { bankConfigured, vietQrImageUrl } from "@/lib/vietqr";

export const metadata: Metadata = { title: "Chi tiết đăng ký" };
type Params = Promise<{ id: string }>;

function Row({ label, value, copy }: { label: string; value: string; copy?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line-soft py-2 last:border-0">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="flex items-center gap-2 text-right font-semibold">
        <span>{value}</span>
        {copy && <CopyButton value={value} />}
      </dd>
    </div>
  );
}

async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const v = await requireViewer(`/dang-ky-cua-toi/${id}`);
  const r = await myRegistration(v.claims, id);
  if (!r) notFound();
  const settings = await getSettings();
  const st = REG_STATUS[r.status];
  const transfer = `MOS ${r.code}`;
  const bank = settings.bank;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <Card title={<span className="flex items-center gap-3">Mã đăng ký {r.code} <Badge tone={st.tone}>{st.label}</Badge></span>}>
          <dl>
            <Row label="Môn thi" value={r.subject_name} />
            <Row label="Thời gian" value={fmtSessionTime(r.starts_at, r.ends_at)} />
            <Row label="Phòng thi" value={`${r.venue_name}${r.building ? ` · ${r.building}` : ""}`} />
            <Row label="Lệ phí" value={fmtMoney(r.fee)} />
            <Row label="Ngày đăng ký" value={fmtDateTime(r.created_at)} />
          </dl>
        </Card>

        {r.status === "held" && r.hold_expires_at && (
          <Alert tone="warn" title="Đang giữ chỗ cho bạn">
            Còn <Countdown until={r.hold_expires_at} /> để chuyển khoản và gửi biên lai (hạn {fmtDateTime(r.hold_expires_at)}).
            {r.source === "waitlist" && " Chỗ này đến từ danh sách chờ."} Quá hạn, chỗ sẽ tự trả lại.
          </Alert>
        )}
        {r.status === "pending_review" && (
          <Alert tone="info" title="Đã nhận biên lai – chờ CLB xác nhận">
            Chỗ của bạn vẫn được giữ trong lúc CLB kiểm tra. Bạn sẽ nhận email khi đăng ký được xác nhận.
          </Alert>
        )}
        {r.status === "confirmed" && (
          <Alert tone="ok" title="Đăng ký đã được xác nhận">
            <p>Tải phiếu dự thi và mang theo cùng bản gốc CCCD/hộ chiếu. Có mặt trước giờ thi 30 phút.</p>
            {r.session_status === "finalized" && (
              <p className="mt-1">Danh sách đã chốt và gửi IIG. Mọi thay đổi thực hiện theo quy định của IIG.</p>
            )}
            <div className="mt-3">
              <LinkButton href={`/api/registrations/${r.id}/ticket`} prefetch={false} target="_blank">
                Tải phiếu dự thi (PDF)
              </LinkButton>
            </div>
          </Alert>
        )}
        {["expired", "cancelled", "rejected"].includes(r.status) && (
          <Alert tone={r.status === "rejected" ? "danger" : "muted"} title={st.label}>
            {r.cancel_reason ? <p>Lý do: {r.cancel_reason}</p> : r.status === "expired" ? <p>Đã quá thời gian giữ chỗ.</p> : null}
            <div className="mt-3">
              <LinkButton href="/lich-thi" variant="secondary">Đăng ký ca khác</LinkButton>
            </div>
          </Alert>
        )}
      </div>

      {(r.status === "held" || r.status === "pending_review") && (
        <aside className="space-y-5">
          {r.status === "held" && (
            <Card title="1. Chuyển khoản">
              {bankConfigured(bank) ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={vietQrImageUrl(bank, r.fee, transfer)}
                    alt={`Mã VietQR chuyển ${fmtMoney(r.fee)} với nội dung ${transfer}`}
                    className="mx-auto mb-3 w-56 rounded border border-line"
                    width={224}
                    height={268}
                  />
                  <dl>
                    <Row label="Ngân hàng" value={bank.bank_name || bank.bank_bin} />
                    <Row label="Số tài khoản" value={bank.account_no} copy />
                    <Row label="Chủ tài khoản" value={bank.account_name} />
                    <Row label="Số tiền" value={fmtMoney(r.fee)} />
                    <Row label="Nội dung" value={transfer} copy />
                  </dl>
                  <p className="mt-2 text-xs text-ink-2">Ghi đúng nội dung chuyển khoản để CLB đối soát nhanh.</p>
                </>
              ) : (
                <Alert tone="warn">CLB chưa cấu hình tài khoản nhận tiền. Vui lòng liên hệ CLB.</Alert>
              )}
            </Card>
          )}
          <Card title={r.status === "held" ? "2. Gửi biên lai" : "Gửi lại biên lai"}>
            <ReceiptForm id={r.id} replacing={r.status === "pending_review"} />
          </Card>
          {r.status === "held" && <CancelHoldButton id={r.id} />}
        </aside>
      )}
    </div>
  );
}

export default function RegistrationDetailPage({ params }: { params: Params }) {
  return (
    <>
      <PageHeader title="Chi tiết đăng ký" actions={<LinkButton href="/dang-ky-cua-toi" variant="secondary">← Tất cả đăng ký</LinkButton>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content params={params} />
      </Suspense>
    </>
  );
}
