import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Alert, Card, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { RegisterForm } from "@/components/register-form";
import { SeatMeter } from "@/components/session-list";
import { profileComplete, requireViewer } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtSessionTime, publicSessionState } from "@/lib/format";
import { getPublicSession } from "@/lib/queries/public";
import { myActiveSubjects } from "@/lib/queries/candidate";
import { getSettings } from "@/lib/queries/settings";
import { withAnon } from "@/lib/db";

export const metadata: Metadata = { title: "Đăng ký ca thi" };

type Params = Promise<{ sessionId: string }>;
type SP = Promise<Record<string, string | undefined>>;

async function Content({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { sessionId } = await params;
  const sp = await searchParams;
  const v = await requireViewer(`/dang-ky/${sessionId}`);
  const session = await getPublicSession(sessionId);
  if (!session || session.status === "draft") notFound();
  const [settings, active] = await Promise.all([getSettings(), myActiveSubjects(v.claims)]);
  const st = publicSessionState(session);
  const p = v.profile;

  const prereqIds = session.subjects.map((s) => s.requires_subject_id).filter(Boolean) as string[];
  const prereqNames = prereqIds.length
    ? Object.fromEntries(
        (await withAnon((tx) => tx`select id, name from subjects where id = any(${prereqIds}::uuid[])`)).map((r) => [r.id, r.name]),
      )
    : {};
  const subjects = session.subjects.map((s) => ({
    ...s,
    prerequisiteName: s.requires_subject_id ? (prereqNames[s.requires_subject_id] ?? null) : null,
  }));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="space-y-5">
        <Card title="Ca thi">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-ink-2">Thời gian</dt>
              <dd className="font-semibold">{fmtSessionTime(session.starts_at, session.ends_at)}</dd>
            </div>
            <div>
              <dt className="text-ink-2">Phòng thi</dt>
              <dd className="font-semibold">
                {session.venue_name}
                {session.building && ` · ${session.building}`}
              </dd>
            </div>
            <div>
              <dt className="text-ink-2">Hạn đăng ký</dt>
              <dd className="font-semibold">{fmtDateTime(session.reg_closes_at)}</dd>
            </div>
            <div>
              <dt className="text-ink-2">Còn trống</dt>
              <dd>
                <SeatMeter capacity={session.capacity} taken={session.seats_taken} />
              </dd>
            </div>
          </dl>
          {session.note && <p className="mt-3 text-sm text-ink-2">{session.note}</p>}
        </Card>

        <Card title="Đăng ký">
          {!profileComplete(p) ? (
            <Alert tone="warn" title="Bạn cần hoàn thiện hồ sơ trước">
              <p className="mb-3">Thông tin hồ sơ được dùng để lập danh sách gửi IIG.</p>
              <LinkButton href={`/ho-so?next=${encodeURIComponent(`/dang-ky/${sessionId}`)}`}>Hoàn thiện hồ sơ</LinkButton>
            </Alert>
          ) : st.canRegister || st.canWaitlist ? (
            session.waitlist_enabled || st.canRegister ? (
              <RegisterForm
                sessionId={session.id}
                subjects={subjects}
                activeSubjects={active}
                defaultSubject={sp.subject}
                mode={st.canRegister ? "register" : "waitlist"}
                holdMinutes={settings.hold_minutes}
              />
            ) : (
              <Alert tone="danger">Ca thi đã hết chỗ.</Alert>
            )
          ) : (
            <Alert tone={st.tone === "danger" ? "danger" : "info"}>
              Ca thi hiện không nhận đăng ký ({st.label.toLowerCase()}).{" "}
              <Link href="/lich-thi" className="font-semibold text-bk-red underline">
                Xem ca khác
              </Link>
            </Alert>
          )}
        </Card>
      </div>

      <aside>
        <Card title="Thông tin dự thi" actions={<LinkButton href={`/ho-so?next=${encodeURIComponent(`/dang-ky/${sessionId}`)}`} variant="ghost" size="sm">Sửa</LinkButton>}>
          <dl className="space-y-2 text-sm">
            <div><dt className="text-ink-2">Họ và tên</dt><dd className="font-semibold">{p.full_name || "—"}</dd></div>
            <div><dt className="text-ink-2">Ngày sinh</dt><dd className="font-semibold">{fmtDate(p.dob) || "—"}</dd></div>
            <div><dt className="text-ink-2">{p.id_type === "passport" ? "Hộ chiếu" : "CCCD"}</dt><dd className="font-semibold">{p.id_number || "—"}</dd></div>
            <div><dt className="text-ink-2">MSSV</dt><dd className="font-semibold">{p.student_code || "—"}</dd></div>
          </dl>
          <p className="mt-3 rounded bg-warn-50 p-2 text-xs text-warn">
            Thông tin phải khớp chính xác với CCCD/hộ chiếu bản gốc mang theo ngày thi.
          </p>
        </Card>
      </aside>
    </div>
  );
}

export default function RegisterPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <>
      <PageHeader title="Đăng ký ca thi" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
