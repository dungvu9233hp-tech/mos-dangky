import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, PageHeader, Skeleton, Alert } from "@/components/ui";
import { ProfileForm } from "@/components/profile-form";
import { profileComplete, requireViewer } from "@/lib/auth";
import { profileLocked } from "@/lib/queries/candidate";
import { safeNext } from "@/lib/safe-next";
import { env } from "@/lib/env";
import { ChangePasswordForm } from "@/components/password-login";

export const metadata: Metadata = { title: "Hồ sơ" };

type SP = Promise<Record<string, string | undefined>>;

async function ProfileContent({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireViewer("/ho-so");
  const locked = await profileLocked(v.claims);
  const next = sp.next ? safeNext(sp.next) : undefined;
  return (
    <>
      {!profileComplete(v.profile) && (
        <div className="mb-4">
          <Alert tone="warn" title="Hoàn thiện hồ sơ để đăng ký thi">
            Thông tin này được gửi cho IIG Việt Nam. Họ tên, ngày sinh và số giấy tờ phải khớp chính xác với CCCD/hộ chiếu
            bạn mang theo ngày thi.
          </Alert>
        </div>
      )}
      <Card>
        <ProfileForm profile={v.profile} locked={locked} next={next} />
      </Card>
      {env().AUTH_MODE === "supabase" && env().LOGIN_METHODS.includes("password") && (
        <Card title="Đổi mật khẩu" className="mt-5">
          <ChangePasswordForm />
        </Card>
      )}
    </>
  );
}

export default function ProfilePage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Hồ sơ thí sinh" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <ProfileContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
