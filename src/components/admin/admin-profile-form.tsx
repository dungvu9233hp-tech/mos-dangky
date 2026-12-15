"use client";
import { useActionState } from "react";
import { adminUpdateProfile, type AdminState } from "@/app/admin/actions";
import { Alert, Button, Field, Input, Select } from "../ui";

export function AdminProfileForm({ profile }: { profile: Record<string, string | null> }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(adminUpdateProfile, { ok: false });
  const fe = state.fieldErrors ?? {};
  const val = (k: string) => state.values?.[k] ?? profile[k] ?? "";
  return (
    <form action={action} className="space-y-3" key={state.values ? JSON.stringify(state.values) : "init"}>
      <input type="hidden" name="user_id" value={profile.id ?? ""} />
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="ok">{state.message}</Alert>}
      <Field label="Họ và tên" htmlFor="a-full_name" error={fe.full_name}><Input id="a-full_name" name="full_name" defaultValue={val("full_name")} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Ngày sinh" htmlFor="a-dob" error={fe.dob}><Input id="a-dob" name="dob" type="date" defaultValue={val("dob")} /></Field>
        <Field label="Giới tính" htmlFor="a-gender" error={fe.gender}>
          <Select id="a-gender" name="gender" defaultValue={val("gender")}><option value="male">Nam</option><option value="female">Nữ</option></Select>
        </Field>
        <Field label="Loại giấy tờ" htmlFor="a-id_type">
          <Select id="a-id_type" name="id_type" defaultValue={val("id_type")}><option value="cccd">CCCD</option><option value="passport">Hộ chiếu</option></Select>
        </Field>
        <Field label="Số giấy tờ" htmlFor="a-id_number" error={fe.id_number}><Input id="a-id_number" name="id_number" defaultValue={val("id_number")} /></Field>
        <Field label="SĐT" htmlFor="a-phone" error={fe.phone}><Input id="a-phone" name="phone" defaultValue={val("phone")} /></Field>
        <Field label="MSSV" htmlFor="a-student_code" error={fe.student_code}><Input id="a-student_code" name="student_code" defaultValue={val("student_code")} /></Field>
      </div>
      <input type="hidden" name="id_issued_date" value={val("id_issued_date")} />
      <input type="hidden" name="id_issued_place" value={val("id_issued_place")} />
      <input type="hidden" name="school" value={val("school")} />
      <input type="hidden" name="class_name" value={val("class_name")} />
      <p className="text-xs text-ink-2">Nếu ca thi đã chốt, nhớ báo IIG về thay đổi.</p>
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Đang lưu…" : "Lưu hồ sơ"}</Button>
    </form>
  );
}
