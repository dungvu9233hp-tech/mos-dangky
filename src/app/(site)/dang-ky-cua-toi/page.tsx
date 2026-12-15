import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, Badge, Button, Card, EmptyState, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { REG_STATUS, fmtDateTime, fmtMoney, fmtSessionTime } from "@/lib/format";
import { myRegistrations, myWaitlist } from "@/lib/queries/candidate";
import { leaveWaitlist } from "../actions";

export const metadata: Metadata = { title: "Đăng ký của tôi" };
type SP = Promise<Record<string, string | undefined>>;

async function Content({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireViewer("/dang-ky-cua-toi");
  const [regs, waits] = await Promise.all([myRegistrations(v.claims), myWaitlist(v.claims)]);

  return (
    <div className="space-y-6">
      {sp.waitlist && <Alert tone="ok">Bạn đã vào danh sách chờ. Hệ thống sẽ gửi email khi có chỗ.</Alert>}
      {regs.length === 0 && waits.length === 0 ? (
        <EmptyState title="Bạn chưa có đăng ký nào">
          <LinkButton href="/lich-thi" className="mt-3">Xem lịch thi</LinkButton>
        </EmptyState>
      ) : (
        <ul className="space-y-3" data-testid="my-registrations">
          {regs.map((r) => {
            const st = REG_STATUS[r.status];
            return (
              <li key={r.id}>
                <Link
                  href={`/dang-ky-cua-toi/${r.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-bk)] border border-line bg-white p-4 hover:border-bk-red/40"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {r.subject_name} <span className="font-normal text-ink-2">· mã {r.code}</span>
                    </p>
                    <p className="text-sm text-ink-2">
                      {fmtSessionTime(r.starts_at, r.ends_at)} · {r.venue_name}
                      {r.building && ` · ${r.building}`}
                    </p>
                    {r.status === "held" && r.hold_expires_at && (
                      <p className="mt-1 text-sm text-warn">Thanh toán trước {fmtDateTime(r.hold_expires_at)}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm tabular-nums">{fmtMoney(r.fee)}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {waits.length > 0 && (
        <Card title="Danh sách chờ">
          <ul className="divide-y divide-line-soft">
            {waits.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">{w.subject_name}</p>
                  <p className="text-sm text-ink-2">
                    {fmtSessionTime(w.starts_at, w.ends_at)} · {w.venue_name} · vị trí thứ {w.position}
                  </p>
                </div>
                <form action={leaveWaitlist}>
                  <input type="hidden" name="id" value={w.id} />
                  <Button type="submit" variant="ghost" size="sm">Rời hàng chờ</Button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function MyRegistrationsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Đăng ký của tôi" actions={<LinkButton href="/lich-thi" variant="secondary">Đăng ký thêm</LinkButton>} />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
