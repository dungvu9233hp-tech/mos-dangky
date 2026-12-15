import { Suspense } from "react";
import { Card, Field, Input, PageHeader, Select, Skeleton, Textarea } from "@/components/ui";
import { ActionForm } from "@/components/admin/action-form";
import { requireRole } from "@/lib/auth";
import { fmtSessionTime } from "@/lib/format";
import { adminSessions } from "@/lib/queries/admin";
import { createRegistration } from "../../actions";

async function Content() {
  const v = await requireRole("admin", "/admin/dang-ky/moi");
  const sessions = (await adminSessions(v.claims, "upcoming")).filter((s) => ["open", "paused", "closed"].includes(s.status));
  return (
    <Card>
      <p className="mb-4 text-sm text-ink-2">
        Dùng khi CLB đã thu lệ phí trực tiếp. Thí sinh cần đăng nhập hệ thống ít nhất một lần và hoàn thiện hồ sơ. Đăng ký được
        xác nhận ngay và thí sinh nhận email.
      </p>
      <ActionForm action={createRegistration} submitLabel="Tạo đăng ký đã xác nhận">
        <Field label="Email thí sinh" htmlFor="c-email" required><Input id="c-email" name="email" type="email" required /></Field>
        <Field label="Ca thi & môn" htmlFor="c-target" required>
          <Select id="c-target" name="target" required defaultValue="">
            <option value="" disabled>Chọn…</option>
            {sessions.flatMap((s) =>
              s.subjects.map((sj) => (
                <option key={`${s.id}:${sj.id}`} value={`${s.id}:${sj.id}`}>
                  {fmtSessionTime(s.starts_at, s.ends_at)} · {s.venue_name} · {sj.name} (còn {s.capacity - s.seats_taken})
                </option>
              )),
            )}
          </Select>
        </Field>
        <Field label="Ghi chú" htmlFor="c-note"><Textarea id="c-note" name="note" rows={2} /></Field>
      </ActionForm>
    </Card>
  );
}

export default function NewRegistrationPage() {
  return (
    <>
      <PageHeader title="Đăng ký hộ thí sinh" />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Content />
      </Suspense>
    </>
  );
}
