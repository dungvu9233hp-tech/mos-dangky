import type { Metadata } from "next";
import { Suspense } from "react";
import { Button, EmptyState, Field, Input, LinkButton, PageHeader, Select, Skeleton } from "@/components/ui";
import { SessionList } from "@/components/session-list";
import { listPublicSessions } from "@/lib/queries/public";

export const metadata: Metadata = { title: "Lịch thi" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function Results({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const sessions = await listPublicSessions({
    app: one(sp.app), version: one(sp.version), level: one(sp.level),
    from: one(sp.from), to: one(sp.to), available: one(sp.available) === "1",
  });
  if (!sessions.length) {
    return <EmptyState title="Không có ca thi phù hợp">Thử bỏ bớt bộ lọc hoặc quay lại sau.</EmptyState>;
  }
  return (
    <>
      <p className="mb-3 text-sm text-ink-2">{sessions.length} ca thi · số chỗ trống tự cập nhật</p>
      <SessionList sessions={sessions} />
    </>
  );
}

async function Filters({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <form className="mb-5 grid grid-cols-2 gap-3 rounded-[var(--radius-bk)] border border-line bg-white p-4 sm:grid-cols-3 lg:grid-cols-6" role="search">
      <Field label="Ứng dụng" htmlFor="f-app">
        <Select id="f-app" name="app" defaultValue={one(sp.app)}>
          <option value="">Tất cả</option>
          <option value="word">Word</option>
          <option value="excel">Excel</option>
          <option value="powerpoint">PowerPoint</option>
          <option value="outlook">Outlook</option>
          <option value="access">Access</option>
        </Select>
      </Field>
      <Field label="Phiên bản" htmlFor="f-version">
        <Select id="f-version" name="version" defaultValue={one(sp.version)}>
          <option value="">Tất cả</option>
          <option value="365">365 Apps</option>
          <option value="2019">2019</option>
          <option value="2016">2016</option>
        </Select>
      </Field>
      <Field label="Cấp độ" htmlFor="f-level">
        <Select id="f-level" name="level" defaultValue={one(sp.level)}>
          <option value="">Tất cả</option>
          <option value="specialist">Specialist</option>
          <option value="expert">Expert</option>
        </Select>
      </Field>
      <Field label="Từ ngày" htmlFor="f-from">
        <Input id="f-from" type="date" name="from" defaultValue={one(sp.from)} />
      </Field>
      <Field label="Đến ngày" htmlFor="f-to">
        <Input id="f-to" type="date" name="to" defaultValue={one(sp.to)} />
      </Field>
      <div className="col-span-2 flex flex-col justify-end gap-2 sm:col-span-1">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="available" value="1" defaultChecked={one(sp.available) === "1"} className="h-4 w-4 accent-bk-red" />
          Chỉ ca còn chỗ
        </label>
        <div className="flex gap-2">
          <Button type="submit" size="sm" className="flex-1">Lọc</Button>
          <LinkButton href="/lich-thi" variant="secondary" size="sm">Xóa</LinkButton>
        </div>
      </div>
    </form>
  );
}

export default function SchedulePage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Lịch thi MOS" description="Chọn ca thi phù hợp rồi bấm Đăng ký. Bạn cần đăng nhập bằng email trường." />
      <Suspense fallback={<Skeleton className="mb-5 h-24" />}>
        <Filters searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}
