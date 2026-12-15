"use client";
import { useActionState, useState } from "react";
import { joinWaitlist, reserveSlot, type FormState } from "@/app/(site)/actions";
import type { SessionSubject } from "@/lib/queries/public";
import { LEVEL_LABEL, fmtMoney } from "@/lib/format";
import { Alert, Badge, Button } from "./ui";

export function RegisterForm({
  sessionId,
  subjects,
  activeSubjects,
  defaultSubject,
  mode,
  holdMinutes,
}: {
  sessionId: string;
  subjects: (SessionSubject & { prerequisiteName?: string | null })[];
  activeSubjects: Record<string, string>;
  defaultSubject?: string;
  mode: "register" | "waitlist";
  holdMinutes: number;
}) {
  const action = mode === "register" ? reserveSlot : joinWaitlist;
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, { ok: false });
  const selectable = subjects.filter((s) => !activeSubjects[s.id]);
  const [selected, setSelected] = useState<string>(
    selectable.find((s) => s.id === defaultSubject)?.id ?? selectable[0]?.id ?? "",
  );
  const subject = subjects.find((s) => s.id === selected);
  const needsAck = Boolean(subject?.prerequisiteName);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="session_id" value={sessionId} />
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <fieldset>
        <legend className="mb-2 font-semibold">Chọn môn thi</legend>
        <div className="space-y-2">
          {subjects.map((s) => {
            const taken = activeSubjects[s.id];
            return (
              <label
                key={s.id}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-bk)] border px-4 py-3 ${
                  selected === s.id ? "border-bk-red bg-bk-red-50" : "border-line bg-white"
                } ${taken ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <span className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="subject_id"
                    value={s.id}
                    checked={selected === s.id}
                    disabled={Boolean(taken)}
                    onChange={() => setSelected(s.id)}
                    className="h-4 w-4 accent-bk-red"
                  />
                  <span>
                    <span className="font-medium">{s.name}</span>{" "}
                    <Badge tone={s.level === "expert" ? "info" : "muted"}>{LEVEL_LABEL[s.level]}</Badge>
                    {taken && <span className="ml-2 text-xs text-ink-2">Bạn đã có đăng ký môn này</span>}
                  </span>
                </span>
                <span className="font-semibold whitespace-nowrap tabular-nums">{fmtMoney(s.fee)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {needsAck && (
        <label className="flex items-start gap-3 rounded-[var(--radius-bk)] border border-warn/30 bg-warn-50 p-3 text-sm">
          <input type="checkbox" required className="mt-0.5 h-4 w-4 accent-bk-red" />
          <span>
            Môn này yêu cầu đã thi đạt <b>{subject?.prerequisiteName}</b> trước. Tôi xác nhận đã đáp ứng điều kiện.
          </span>
        </label>
      )}

      {mode === "register" ? (
        <>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="confirm_no_change" required className="mt-0.5 h-4 w-4 accent-bk-red" />
            <span>
              Tôi đã kiểm tra kỹ ngày giờ, môn thi và hồ sơ. Tôi hiểu rằng <b>hệ thống không hỗ trợ đổi ca</b> và chỉ hủy được
              khi chưa thanh toán.
            </span>
          </label>
          <Button type="submit" size="lg" disabled={pending || !selected} className="w-full sm:w-auto">
            {pending ? "Đang giữ chỗ…" : `Giữ chỗ (${holdMinutes} phút để thanh toán)`}
          </Button>
        </>
      ) : (
        <>
          <Alert tone="info">
            Ca thi đã hết chỗ. Khi có người hủy hoặc CLB tăng slot, hệ thống tự giữ chỗ cho người đầu danh sách chờ và gửi
            email cho bạn.
          </Alert>
          <Button type="submit" variant="secondary" size="lg" disabled={pending || !selected}>
            {pending ? "Đang xử lý…" : "Vào danh sách chờ"}
          </Button>
        </>
      )}
    </form>
  );
}
