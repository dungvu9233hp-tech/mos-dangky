"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { checkSignupEmail, finishPasswordLogin } from "@/app/(site)/dang-nhap/actions";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { Alert, Button, Field, Input } from "./ui";

const MIN_PASSWORD = 8;

function message(err: { code?: string; status?: number; message?: string }): string {
  switch (err.code) {
    case "invalid_credentials":
      return "Sai email hoặc mật khẩu.";
    case "user_already_exists":
    case "email_exists":
      return "Email này đã có tài khoản. Hãy chuyển sang tab Đăng nhập. Nếu bạn chưa từng tạo tài khoản, có thể ai đó đã dùng email của bạn – liên hệ CLB và mang thẻ sinh viên để được thu hồi.";
    case "weak_password":
      return `Mật khẩu quá yếu. Dùng ít nhất ${MIN_PASSWORD} ký tự, gồm cả chữ và số.`;
    case "email_not_confirmed":
      return "Email chưa được xác nhận. Mở email xác nhận rồi bấm vào link trong đó.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Bạn thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.";
    case "signup_disabled":
    case "email_provider_disabled":
      return "CLB đang tắt chức năng tạo tài khoản.";
  }
  if (err.status === 429) return "Bạn thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.";
  return "Không thực hiện được, vui lòng thử lại.";
}

/** Đăng nhập / tạo tài khoản bằng email trường + mật khẩu (Supabase, gọi trực tiếp từ trình duyệt). */
export function PasswordLogin({ next }: { next: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const finish = async () => {
    const r = await finishPasswordLogin(next);
    if (!r.ok) {
      setError(r.error ?? "Không đăng nhập được.");
      return;
    }
    router.replace(r.target ?? "/");
    router.refresh();
  };

  const submit = (fd: FormData) =>
    start(async () => {
      setError(null);
      setInfo(null);
      const supabase = supabaseBrowser();
      if (!supabase) {
        setError("Website chưa cấu hình Supabase (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).");
        return;
      }
      const email = String(fd.get("email") ?? "").trim().toLowerCase();
      const password = String(fd.get("password") ?? "");
      if (mode === "signup") {
        if (password.length < MIN_PASSWORD) return setError(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`);
        if (password !== String(fd.get("password2") ?? "")) return setError("Hai lần nhập mật khẩu không khớp.");
        const check = await checkSignupEmail(email);
        if (!check.ok) return setError(check.error ?? "Email không hợp lệ.");
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (err) return setError(message(err));
        if (!data.session) {
          // Supabase đang bật "Confirm email"
          setInfo(`Đã tạo tài khoản. Mở email gửi tới ${email} và bấm link xác nhận, sau đó đăng nhập.`);
          setMode("login");
          return;
        }
        await finish();
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) return setError(message(err));
        await finish();
      }
    });

  const tab = (m: "login" | "signup", label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => {
        setMode(m);
        setError(null);
        setInfo(null);
      }}
      className={clsx(
        "flex-1 border-b-2 py-2 text-sm font-semibold",
        mode === m ? "border-bk-red text-bk-red" : "border-transparent text-ink-2 hover:text-ink",
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <div role="tablist" className="flex border-b border-line">
        {tab("login", "Đăng nhập")}
        {tab("signup", "Tạo tài khoản")}
      </div>
      {info && <Alert tone="ok">{info}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <form action={submit} className="space-y-3" key={mode}>
        <Field label="Email trường" htmlFor="pw-email" required hint={mode === "signup" ? "Chỉ nhận email @sis.hust.edu.vn / @hust.edu.vn" : undefined}>
          <Input id="pw-email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Mật khẩu" htmlFor="pw-password" required hint={mode === "signup" ? `Ít nhất ${MIN_PASSWORD} ký tự` : undefined}>
          <Input id="pw-password" name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required />
        </Field>
        {mode === "signup" && (
          <Field label="Nhập lại mật khẩu" htmlFor="pw-password2" required>
            <Input id="pw-password2" name="password2" type="password" autoComplete="new-password" required />
          </Field>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Đang xử lý…" : mode === "signup" ? "Tạo tài khoản" : "Đăng nhập"}
        </Button>
      </form>
      {mode === "login" && (
        <p className="text-xs text-ink-2">
          Quên mật khẩu? Liên hệ CLB, mang theo thẻ sinh viên để được cấp mật khẩu tạm, sau đó đổi lại trong trang Hồ sơ.
        </p>
      )}
    </div>
  );
}

export function ChangePasswordForm() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      action={(fd) =>
        start(async () => {
          setMsg(null);
          const pw = String(fd.get("new_password") ?? "");
          if (pw.length < MIN_PASSWORD) return setMsg({ ok: false, text: `Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.` });
          if (pw !== String(fd.get("new_password2") ?? "")) return setMsg({ ok: false, text: "Hai lần nhập mật khẩu không khớp." });
          const supabase = supabaseBrowser();
          const { error } = (await supabase?.auth.updateUser({ password: pw })) ?? { error: { message: "no client" } };
          setMsg(error ? { ok: false, text: message(error as { code?: string }) } : { ok: true, text: "Đã đổi mật khẩu." });
        })
      }
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
    >
      <Field label="Mật khẩu mới" htmlFor="new_password">
        <Input id="new_password" name="new_password" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Nhập lại mật khẩu mới" htmlFor="new_password2">
        <Input id="new_password2" name="new_password2" type="password" autoComplete="new-password" required />
      </Field>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Đang lưu…" : "Đổi mật khẩu"}
      </Button>
      {msg && (
        <div className="sm:col-span-3">
          <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert>
        </div>
      )}
    </form>
  );
}
