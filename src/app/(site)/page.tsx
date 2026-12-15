import { Suspense } from "react";
import { Alert, Card, EmptyState, LinkButton, Skeleton } from "@/components/ui";
import { SessionList } from "@/components/session-list";
import { listPublicSessions } from "@/lib/queries/public";
import { getSettings } from "@/lib/queries/settings";

async function Announcement() {
  const { announcement } = await getSettings();
  if (!announcement?.enabled || !announcement.text) return null;
  return (
    <div className="mb-6">
      <Alert tone="warn" title="Thông báo">
        <p className="whitespace-pre-line">{announcement.text}</p>
      </Alert>
    </div>
  );
}

async function Upcoming() {
  const sessions = await listPublicSessions({ available: true, limit: 6 });
  if (!sessions.length) {
    return (
      <EmptyState title="Hiện chưa có ca thi nào đang mở đăng ký">
        Theo dõi fanpage CLB để nhận thông báo đợt thi tiếp theo.
      </EmptyState>
    );
  }
  return <SessionList sessions={sessions} />;
}

async function HoldMinutes() {
  const s = await getSettings();
  return <>{s.hold_minutes}</>;
}

const STEPS = [
  { t: "Đăng nhập", d: "Bằng tài khoản Microsoft của trường (@sis.hust.edu.vn)." },
  { t: "Hoàn thiện hồ sơ", d: "Họ tên, ngày sinh, CCCD khớp giấy tờ bản gốc." },
  { t: "Chọn ca & giữ chỗ", d: null },
  { t: "Chuyển khoản & tải biên lai", d: "CLB xác nhận, bạn tải phiếu dự thi." },
];

export default function HomePage() {
  return (
    <>
      <Suspense fallback={null}>
        <Announcement />
      </Suspense>

      <section className="mb-8 grid gap-6 rounded-[var(--radius-bk)] border border-line bg-white p-6 md:grid-cols-[1.4fr_1fr] md:p-8">
        <div>
          <p className="text-sm font-semibold text-bk-red">Microsoft Office Specialist</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Đăng ký thi chứng chỉ MOS</h1>
          <p className="mt-3 max-w-xl text-ink-2">
            Cổng đăng ký dành cho sinh viên Đại học Bách khoa Hà Nội. Chọn ca thi, giữ chỗ, thanh toán và nhận phiếu dự
            thi trực tuyến. Danh sách được CLB tổng hợp và gửi IIG Việt Nam.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <LinkButton href="/lich-thi" size="lg">
              Xem lịch thi
            </LinkButton>
            <LinkButton href="/huong-dan" variant="secondary" size="lg">
              Hướng dẫn
            </LinkButton>
          </div>
        </div>
        <ol className="grid gap-3 self-center">
          {STEPS.map((s, i) => (
            <li key={s.t} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-bk-red-50 text-sm font-bold text-bk-red">
                {i + 1}
              </span>
              <span>
                <span className="block font-semibold">{s.t}</span>
                <span className="block text-sm text-ink-2">
                  {s.d ?? (
                    <>
                      Hệ thống giữ chỗ{" "}
                      <Suspense fallback="15">
                        <HoldMinutes />
                      </Suspense>{" "}
                      phút để bạn thanh toán.
                    </>
                  )}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <Card title="Ca thi đang mở đăng ký" actions={<LinkButton href="/lich-thi" variant="ghost" size="sm">Xem tất cả →</LinkButton>}>
        <Suspense fallback={<Skeleton className="h-40" />}>
          <Upcoming />
        </Suspense>
      </Card>
    </>
  );
}
