import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { Markdown } from "@/components/markdown";
import { getSettings } from "@/lib/queries/settings";
import { DEFAULT_GUIDE } from "@/lib/default-guide";

export const metadata: Metadata = { title: "Hướng dẫn" };

async function Guide() {
  const s = await getSettings();
  return <Markdown source={s.guide_markdown?.trim() ? s.guide_markdown : DEFAULT_GUIDE} />;
}

export default function GuidePage() {
  return (
    <>
      <PageHeader title="Hướng dẫn đăng ký và dự thi" />
      <Card>
        <Suspense fallback={<Skeleton className="h-64" />}>
          <Guide />
        </Suspense>
      </Card>
    </>
  );
}
