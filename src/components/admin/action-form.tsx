"use client";
import { useActionState, type ReactNode } from "react";
import type { AdminState } from "@/app/admin/actions";
import { Alert, Button } from "../ui";
import { toast } from "./toaster";

/** Form nhỏ gọi một server action quản trị và hiện kết quả ngay bên dưới. */
export function ActionForm({
  action,
  children,
  submitLabel,
  variant = "primary",
  size = "md",
  className,
  inline,
}: {
  action: (prev: AdminState, fd: FormData) => Promise<AdminState>;
  children?: ReactNode;
  submitLabel: string;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  className?: string;
  inline?: boolean;
}) {
  // Gọi toast ngay khi action xong: phần tử có thể bị gỡ khỏi trang trong cùng lần cập nhật
  const [state, formAction, pending] = useActionState<AdminState, FormData>(async (prev, fd) => {
    const res = await action(prev, fd);
    if (res.ok && res.message) toast(res.message);
    return res;
  }, { ok: false });
  return (
    <form action={formAction} className={className ?? (inline ? "flex flex-wrap items-end gap-2" : "space-y-3")}>
      {children}
      <Button type="submit" variant={variant} size={size} disabled={pending}>
        {pending ? "Đang xử lý…" : submitLabel}
      </Button>
      {state.error && (
        <div className={inline ? "basis-full" : undefined}>
          <Alert tone="danger">{state.error}</Alert>
        </div>
      )}
      {state.ok && state.message && (
        <div className={inline ? "basis-full" : undefined}>
          <Alert tone="ok">{state.message}</Alert>
        </div>
      )}
    </form>
  );
}
