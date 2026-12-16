"use client";
import { useActionState, useState } from "react";
import { sendLoginCode, verifyLoginCode, type CodeLoginState } from "@/app/(site)/dang-nhap/actions";
import { Alert, Button, Field, Input } from "./ui";

/** Đăng nhập bằng mã gửi về email trường (2 bước). */
export function CodeLogin({ next }: { next: string }) {
  const [sent, sendAction, sending] = useActionState<CodeLoginState, FormData>(sendLoginCode, { step: "email" });
  const [verified, verifyAction, verifying] = useActionState<CodeLoginState, FormData>(verifyLoginCode, { step: "code" });
  const [restart, setRestart] = useState(0);
  const onCodeStep = sent.step === "code" && sent.email && restart === 0;

  if (!onCodeStep) {
    return (
      <form action={(fd) => { setRestart(0); return sendAction(fd); }} className="space-y-3" key={`email-${restart}`}>
        <input type="hidden" name="next" value={next} />
        {sent.error && <Alert tone="danger">{sent.error}</Alert>}
        <Field label="Email trường" htmlFor="login-email" required hint="Ví dụ: an.nv225001@sis.hust.edu.vn">
          <Input id="login-email" name="email" type="email" autoComplete="email" required defaultValue={sent.email} />
        </Field>
        <Button type="submit" className="w-full" disabled={sending}>
          {sending ? "Đang gửi mã…" : "Gửi mã đăng nhập"}
        </Button>
      </form>
    );
  }

  return (
    <div className="space-y-3">
      {sent.info && !verified.error && <Alert tone="ok">{sent.info}</Alert>}
      {verified.error && <Alert tone="danger">{verified.error}</Alert>}
      <form action={verifyAction} className="space-y-3">
        <input type="hidden" name="email" value={sent.email} />
        <Field label="Mã đăng nhập" htmlFor="login-code" required hint="Nhập mã trong email, hoặc bấm thẳng vào link trong email.">
          <Input
            id="login-code"
            name="token"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={12}
            autoFocus
            required
            className="text-center text-lg tracking-[0.4em]"
          />
        </Field>
        <Button type="submit" className="w-full" disabled={verifying}>
          {verifying ? "Đang kiểm tra…" : "Đăng nhập"}
        </Button>
      </form>
      <div className="flex justify-between text-sm">
        <button type="button" className="text-ink-2 hover:underline" onClick={() => setRestart((n) => n + 1)}>
          ← Đổi email
        </button>
        <form action={sendAction}>
          <input type="hidden" name="email" value={sent.email} />
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="font-semibold text-bk-red hover:underline" disabled={sending}>
            {sending ? "Đang gửi…" : "Gửi lại mã"}
          </button>
        </form>
      </div>
    </div>
  );
}
