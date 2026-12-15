import { Suspense } from "react";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { SessionForm } from "@/components/admin/session-form";
import { requireRole } from "@/lib/auth";
import { toLocalInput } from "@/lib/format";
import { adminSession, catalog } from "@/lib/queries/admin";
import { defaultsFromSession } from "@/lib/queries/session-form";
import { getSettings } from "@/lib/queries/settings";

type SP = Promise<Record<string, string | undefined>>;

async function Content({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireRole("admin", "/admin/ca-thi/moi");
  const [{ subjects, venues }, settings] = await Promise.all([catalog(v.claims), getSettings()]);
  const from = sp.from ? await adminSession(v.claims, sp.from) : null;
  const defaults = from
    ? defaultsFromSession(from, false)
    : {
        venue_id: "", subject_ids: [], date: "", start_time: "08:00", duration_min: 50, capacity: 30, fee: "",
        reg_opens_at: toLocalInput(new Date()), reg_closes_at: "", waitlist_enabled: true, note: "",
      };
  return (
    <Card>
      {from && <p className="mb-4 text-sm text-ink-2">Nhân bản từ ca có sẵn – chọn ngày thi mới.</p>}
      <SessionForm defaults={defaults} venues={venues} subjects={subjects} closeDays={settings.registration_close_days} editing={false} />
    </Card>
  );
}

export default function NewSessionPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Tạo ca thi" description="Ca mới ở trạng thái Nháp; mở đăng ký ở trang chi tiết ca." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
