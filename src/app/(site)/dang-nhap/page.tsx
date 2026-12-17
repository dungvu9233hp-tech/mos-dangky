import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Alert, Button, Card, Field, Input, Skeleton } from "@/components/ui";
import { env } from "@/lib/env";
import { getViewer } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { ERROR_MESSAGES } from "@/lib/errors";
import { devLogin, signInWithMicrosoft } from "./actions";
import { CodeLogin } from "@/components/code-login";
import { PasswordLogin } from "@/components/password-login";

export const metadata: Metadata = { title: "Đăng nhập" };

type SP = Promise<Record<string, string | undefined>>;

function MicrosoftIcon() {
  return (
    <svg viewBox="0 0 21 21" className="h-5 w-5" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

async function LoginBox({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/");
  if (await getViewer()) redirect(next);
  const error = sp.error === "NOT_HUST" ? ERROR_MESSAGES.NOT_HUST : sp.error ? "Đăng nhập không thành công, vui lòng thử lại." : null;
  const dev = env().AUTH_MODE === "dev";
  const methods = env().LOGIN_METHODS;

  return (
    <Card>
      <div className="space-y-4">
        <p className="text-sm text-ink-2">
          Chỉ sinh viên Đại học Bách khoa Hà Nội được đăng ký.{" "}
          {dev
            ? "Nhập email trường (@sis.hust.edu.vn)."
            : methods.includes("password")
              ? "Lần đầu dùng: chọn Tạo tài khoản bằng email trường (@sis.hust.edu.vn)."
              : methods.includes("email")
                ? "Nhập email trường (@sis.hust.edu.vn) để nhận mã đăng nhập."
                : "Dùng tài khoản Microsoft của trường (email @sis.hust.edu.vn)."}
        </p>
        {error && <Alert tone="danger">{error}</Alert>}
        {dev ? (
          <form action={devLogin} className="space-y-3">
            <Alert tone="warn" title="Chế độ phát triển">
              Đăng nhập giả lập (AUTH_MODE=dev). Không dùng trên môi trường thật.
            </Alert>
            <input type="hidden" name="next" value={next} />
            <Field label="Email trường" htmlFor="dev-email" required>
              <Input id="dev-email" name="email" type="email" required placeholder="ten.mssv@sis.hust.edu.vn" />
            </Field>
            <Field label="Họ tên" htmlFor="dev-name">
              <Input id="dev-name" name="name" />
            </Field>
            <Button type="submit" className="w-full">Đăng nhập (dev)</Button>
          </form>
        ) : (
          <div className="space-y-4">
            {methods.includes("password") && <PasswordLogin next={next} />}
            {methods.includes("email") &&
              (methods.includes("password") ? (
                <details className="rounded-[var(--radius-bk)] border border-line p-3">
                  <summary className="cursor-pointer text-sm font-semibold">Đăng nhập bằng mã gửi về email</summary>
                  <div className="mt-3">
                    <CodeLogin next={next} />
                  </div>
                </details>
              ) : (
                <CodeLogin next={next} />
              ))}
            {methods.includes("microsoft") && methods.length > 1 && (
              <div className="flex items-center gap-3 text-xs text-ink-2">
                <span className="h-px flex-1 bg-line" />
                hoặc
                <span className="h-px flex-1 bg-line" />
              </div>
            )}
            {methods.includes("microsoft") && (
              <form action={signInWithMicrosoft}>
                <input type="hidden" name="next" value={next} />
                <Button type="submit" variant="secondary" size="lg" className="w-full">
                  <MicrosoftIcon /> Đăng nhập bằng Microsoft (email trường)
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function LoginPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-4 text-xl font-bold">Đăng nhập</h1>
      <Suspense fallback={<Skeleton className="h-48" />}>
        <LoginBox searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
