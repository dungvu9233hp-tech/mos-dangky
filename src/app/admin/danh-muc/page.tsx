import { Suspense } from "react";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { SubjectForm, VenueForm } from "@/components/admin/catalog-forms";
import { requireRole } from "@/lib/auth";
import { catalog } from "@/lib/queries/admin";

async function Content() {
  const v = await requireRole("admin", "/admin/danh-muc");
  const { subjects, venues } = await catalog(v.claims);
  return (
    <div className="space-y-5">
      <Card title="Môn thi">
        <p className="mb-3 text-sm text-ink-2">Lệ phí mặc định của môn; ca thi có thể đặt lệ phí riêng. Tắt môn để ẩn khỏi form tạo ca.</p>
        <div className="space-y-3 divide-y divide-line-soft">
          {subjects.map((s) => <div key={s.id} className="pt-3"><SubjectForm subject={s} all={subjects} /></div>)}
          <div className="pt-3"><p className="mb-2 text-sm font-semibold">Thêm môn thi</p><SubjectForm all={subjects} /></div>
        </div>
      </Card>
      <Card title="Phòng thi">
        <p className="mb-3 text-sm text-ink-2">Sức chứa tối đa là trần số slot – chỉ quản trị cấp cao được vượt.</p>
        <div className="space-y-3 divide-y divide-line-soft">
          {venues.map((x) => <div key={x.id} className="pt-3"><VenueForm venue={x} /></div>)}
          <div className="pt-3"><p className="mb-2 text-sm font-semibold">Thêm phòng thi</p><VenueForm /></div>
        </div>
      </Card>
    </div>
  );
}

export default function CatalogPage() {
  return (
    <>
      <PageHeader title="Môn thi & phòng thi" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content />
      </Suspense>
    </>
  );
}
