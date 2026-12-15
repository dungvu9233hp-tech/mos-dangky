import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { SessionForm } from "@/components/admin/session-form";
import { requireRole } from "@/lib/auth";
import { adminSession, catalog } from "@/lib/queries/admin";
import { defaultsFromSession } from "@/lib/queries/session-form";
import { getSettings } from "@/lib/queries/settings";

type Params = Promise<{ id: string }>;

async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const v = await requireRole("admin", `/admin/ca-thi/${id}/sua`);
  const [s, { subjects, venues }, settings] = await Promise.all([adminSession(v.claims, id), catalog(v.claims), getSettings()]);
  if (!s) notFound();
  return (
    <Card>
      <SessionForm defaults={defaultsFromSession(s, true)} venues={venues} subjects={subjects} closeDays={settings.registration_close_days} editing />
    </Card>
  );
}

export default function EditSessionPage({ params }: { params: Params }) {
  return (
    <>
      <PageHeader title="Sửa ca thi" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content params={params} />
      </Suspense>
    </>
  );
}
