import { Suspense } from "react";
import { EmptyState, PageHeader, Select, Skeleton, Button } from "@/components/ui";
import { CheckInPanel } from "@/components/admin/check-in-panel";
import { requireRole } from "@/lib/auth";
import { fmtSessionTime } from "@/lib/format";
import { adminSessions, checkInList } from "@/lib/queries/admin";

type SP = Promise<Record<string, string | undefined>>;

async function Content({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireRole("staff", "/admin/check-in");
  const sessions = (await adminSessions(v.claims, "upcoming")).filter((s) => ["finalized", "closed", "open", "paused"].includes(s.status));
  if (!sessions.length) return <EmptyState title="Không có ca thi sắp diễn ra" />;
  const sessionId = sp.session && sessions.some((s) => s.id === sp.session) ? sp.session : sessions[0].id;
  const rows = await checkInList(v.claims, sessionId);
  return (
    <>
      <form className="mb-4 flex flex-wrap gap-2">
        <Select name="session" defaultValue={sessionId} aria-label="Ca thi" className="max-w-xl">
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>{fmtSessionTime(s.starts_at, s.ends_at)} · {s.venue_name} ({s.confirmed} thí sinh)</option>
          ))}
        </Select>
        <Button type="submit" variant="secondary">Chọn ca</Button>
      </form>
      {rows.length ? <CheckInPanel key={sessionId} sessionId={sessionId} rows={rows} /> : <EmptyState title="Ca này chưa có thí sinh đã xác nhận" />}
    </>
  );
}

export default function CheckInPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Check-in ngày thi" description="Quét mã QR trên phiếu dự thi hoặc nhập mã đăng ký, rồi đối chiếu CCCD bản gốc." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
