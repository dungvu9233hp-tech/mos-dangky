"use client";
import { useActionState } from "react";
import { resetCandidatePassword, revokeCandidateAccount, type AdminState } from "@/app/admin/actions";
import { Alert, Button, Input } from "../ui";

export function ResetPasswordButton({ userId, email }: { userId: string; email: string }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(resetCandidatePassword, { ok: false });
  const pw = state.ok ? (state.data as { password: string }).password : null;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="user_id" value={userId} />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        {pending ? "Đang cấp…" : "Cấp mật khẩu tạm"}
      </Button>
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      {pw && (
        <Alert tone="ok" title="Mật khẩu tạm (chỉ hiện một lần)">
          <p>
            Email: <b>{email}</b>
            <br />
            Mật khẩu: <b className="font-mono text-base select-all" data-testid="temp-password">{pw}</b>
          </p>
          <p className="mt-1 text-xs">Đọc cho thí sinh (sau khi đối chiếu thẻ SV) và nhắc họ đổi mật khẩu trong trang Hồ sơ.</p>
        </Alert>
      )}
    </form>
  );
}

export function RevokeAccountForm({ userId }: { userId: string }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(revokeCandidateAccount, { ok: false });
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="user_id" value={userId} />
      <Input name="reason" placeholder="Lý do (vd. chủ email xuất trình thẻ SV)" aria-label="Lý do thu hồi" required className="max-w-sm" />
      <Button type="submit" variant="danger" size="sm" disabled={pending}>
        {pending ? "Đang thu hồi…" : "Thu hồi tài khoản"}
      </Button>
      {state.error && (
        <div className="basis-full">
          <Alert tone="danger">{state.error}</Alert>
        </div>
      )}
    </form>
  );
}
