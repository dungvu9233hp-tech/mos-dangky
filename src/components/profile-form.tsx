"use client";
import { useActionState } from "react";
import { saveProfile, type FormState } from "@/app/(site)/actions";
import type { Profile } from "@/lib/auth";
import { Alert, Button, Field, Input, Select } from "./ui";

export function ProfileForm({ profile, locked, next }: { profile: Profile; locked: boolean; next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveProfile, { ok: false });
  const fe = state.fieldErrors ?? {};
  const err = (k: string) => fe[k];
  // Sau khi gửi lỗi, hiện lại đúng giá trị người dùng vừa nhập
  const val = (k: keyof Profile) => state.values?.[k] ?? (profile[k] as string | null) ?? "";

  return (
    <form action={action} className="space-y-6" noValidate key={state.values ? JSON.stringify(state.values) : "init"}>
      {next && <input type="hidden" name="next" value={next} />}
      {state.ok && state.message && <Alert tone="ok">{state.message}</Alert>}
      {!state.ok && state.error && <Alert tone="danger">{state.error}</Alert>}

      <fieldset className="space-y-4">
        <legend className="mb-2 text-base font-semibold">Thông tin cá nhân</legend>
        {locked && (
          <Alert tone="info">
            Họ tên, ngày sinh và giấy tờ đã khóa vì bạn có đăng ký đang chờ duyệt hoặc đã xác nhận. Cần sửa, vui lòng liên
            hệ CLB.
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Họ và tên" htmlFor="full_name" required error={err("full_name")} hint="Ghi đúng như trên CCCD, có dấu.">
            <Input id="full_name" name="full_name" defaultValue={val("full_name")} readOnly={locked} invalid={!!err("full_name")} autoComplete="name" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Ngày sinh" htmlFor="dob" required error={err("dob")}>
              <Input id="dob" name="dob" type="date" defaultValue={val("dob")} readOnly={locked} invalid={!!err("dob")} />
            </Field>
            <Field label="Giới tính" htmlFor="gender" required error={err("gender")}>
              <Select id="gender" name="gender" defaultValue={val("gender")} invalid={!!err("gender")}>
                <option value="">Chọn…</option>
                <option value="male">Nam</option>
                <option value="female">Nữ</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-[120px_1fr] gap-4">
            <Field label="Loại giấy tờ" htmlFor="id_type" required>
              {locked ? (
                <>
                  <input type="hidden" name="id_type" value={profile.id_type} />
                  <Input id="id_type" value={profile.id_type === "passport" ? "Hộ chiếu" : "CCCD"} readOnly />
                </>
              ) : (
                <Select id="id_type" name="id_type" defaultValue={val("id_type")}>
                  <option value="cccd">CCCD</option>
                  <option value="passport">Hộ chiếu</option>
                </Select>
              )}
            </Field>
            <Field label="Số CCCD/Hộ chiếu" htmlFor="id_number" required error={err("id_number")}>
              <Input id="id_number" name="id_number" inputMode="numeric" defaultValue={val("id_number")} readOnly={locked} invalid={!!err("id_number")} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Ngày cấp" htmlFor="id_issued_date" error={err("id_issued_date")}>
              <Input id="id_issued_date" name="id_issued_date" type="date" defaultValue={val("id_issued_date")} />
            </Field>
            <Field label="Nơi cấp" htmlFor="id_issued_place">
              <Input id="id_issued_place" name="id_issued_place" defaultValue={val("id_issued_place")} />
            </Field>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 text-base font-semibold">Liên hệ & học tập</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Số điện thoại" htmlFor="phone" required error={err("phone")}>
            <Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={val("phone")} invalid={!!err("phone")} autoComplete="tel" />
          </Field>
          <Field label="Email" htmlFor="email" hint="Email trường dùng để đăng nhập và nhận thông báo.">
            <Input id="email" value={profile.email} readOnly />
          </Field>
          <Field label="MSSV" htmlFor="student_code" required error={err("student_code")}>
            <Input id="student_code" name="student_code" inputMode="numeric" defaultValue={val("student_code")} invalid={!!err("student_code")} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Trường/Khoa" htmlFor="school">
              <Input id="school" name="school" defaultValue={val("school")} />
            </Field>
            <Field label="Lớp" htmlFor="class_name">
              <Input id="class_name" name="class_name" defaultValue={val("class_name")} />
            </Field>
          </div>
        </div>
      </fieldset>

      <div className="rounded-[var(--radius-bk)] border border-line bg-[#fafbfc] p-4">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="consent"
            defaultChecked={state.values ? state.values.consent === "on" : Boolean(profile.consent_at)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-bk-red"
            aria-invalid={!!err("consent") || undefined}
          />
          <span>
            Tôi đồng ý cho CLB thu thập và xử lý thông tin cá nhân ở trên (họ tên, ngày sinh, số giấy tờ, liên hệ) để tổ
            chức kỳ thi và gửi danh sách cho IIG Việt Nam, theo Nghị định 13/2023/NĐ-CP. Tôi cam kết thông tin khai báo là
            chính xác.
          </span>
        </label>
        {err("consent") && <p className="mt-1 text-xs text-danger">{err("consent")}</p>}
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending} size="lg">
          {pending ? "Đang lưu…" : "Lưu hồ sơ"}
        </Button>
      </div>
    </form>
  );
}
