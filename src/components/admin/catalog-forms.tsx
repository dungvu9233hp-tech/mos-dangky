"use client";
import { useActionState } from "react";
import { saveSubject, saveVenue, type AdminState } from "@/app/admin/actions";
import { Alert, Button, Field, Input, Select } from "../ui";

type Subject = { id: string; code: string; name: string; app: string; version: string; level: string; default_fee: number; requires_subject_id: string | null; active: boolean; sort_order: number };
type Venue = { id: string; name: string; building: string | null; max_capacity: number; note: string | null; active: boolean };

export function SubjectForm({ subject, all }: { subject?: Subject; all: Subject[] }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(saveSubject, { ok: false });
  const v = state.values;
  const d = (k: keyof Subject) => v?.[k] ?? (subject?.[k] == null ? "" : String(subject[k]));
  const fe = state.fieldErrors ?? {};
  const p = subject ? `s-${subject.id}` : "s-new";
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[110px_1fr_110px_100px_110px_120px_1fr_auto_auto] sm:items-end" key={v ? JSON.stringify(v) : "init"}>
      {subject && <input type="hidden" name="id" value={subject.id} />}
      <Field label="Mã" htmlFor={`${p}-code`} error={fe.code}><Input id={`${p}-code`} name="code" defaultValue={d("code")} required /></Field>
      <Field label="Tên môn" htmlFor={`${p}-name`} error={fe.name}><Input id={`${p}-name`} name="name" defaultValue={d("name")} required /></Field>
      <Field label="Ứng dụng" htmlFor={`${p}-app`}>
        <Select id={`${p}-app`} name="app" defaultValue={d("app") || "excel"}>
          <option value="word">Word</option><option value="excel">Excel</option><option value="powerpoint">PowerPoint</option><option value="outlook">Outlook</option><option value="access">Access</option>
        </Select>
      </Field>
      <Field label="Phiên bản" htmlFor={`${p}-version`}>
        <Select id={`${p}-version`} name="version" defaultValue={d("version") || "365"}><option value="365">365</option><option value="2019">2019</option><option value="2016">2016</option></Select>
      </Field>
      <Field label="Cấp độ" htmlFor={`${p}-level`}>
        <Select id={`${p}-level`} name="level" defaultValue={d("level") || "specialist"}><option value="specialist">Specialist</option><option value="expert">Expert</option></Select>
      </Field>
      <Field label="Lệ phí (đ)" htmlFor={`${p}-fee`} error={fe.default_fee}><Input id={`${p}-fee`} name="default_fee" inputMode="numeric" defaultValue={d("default_fee")} required /></Field>
      <Field label="Yêu cầu đã thi" htmlFor={`${p}-req`}>
        <Select id={`${p}-req`} name="requires_subject_id" defaultValue={d("requires_subject_id")}>
          <option value="">—</option>
          {all.filter((x) => x.id !== subject?.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </Select>
      </Field>
      <label className="flex h-10 items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={subject ? subject.active : true} className="h-4 w-4 accent-bk-red" />Bật</label>
      <input type="hidden" name="sort_order" value={d("sort_order") || "0"} />
      <Button type="submit" size="md" variant={subject ? "secondary" : "primary"} disabled={pending}>{subject ? "Lưu" : "Thêm"}</Button>
      {(state.error || (state.ok && state.message)) && (
        <div className="sm:col-span-9">{state.error ? <Alert tone="danger">{state.error}</Alert> : <Alert tone="ok">{state.message}</Alert>}</div>
      )}
    </form>
  );
}

export function VenueForm({ venue }: { venue?: Venue }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(saveVenue, { ok: false });
  const v = state.values;
  const d = (k: keyof Venue) => v?.[k] ?? (venue?.[k] == null ? "" : String(venue[k]));
  const p = venue ? `v-${venue.id}` : "v-new";
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_120px_120px_1fr_auto_auto] sm:items-end" key={v ? JSON.stringify(v) : "init"}>
      {venue && <input type="hidden" name="id" value={venue.id} />}
      <Field label="Tên phòng" htmlFor={`${p}-name`}><Input id={`${p}-name`} name="name" defaultValue={d("name")} required /></Field>
      <Field label="Tòa nhà" htmlFor={`${p}-building`}><Input id={`${p}-building`} name="building" defaultValue={d("building")} /></Field>
      <Field label="Sức chứa tối đa" htmlFor={`${p}-max`}><Input id={`${p}-max`} name="max_capacity" inputMode="numeric" defaultValue={d("max_capacity")} required /></Field>
      <Field label="Ghi chú" htmlFor={`${p}-note`}><Input id={`${p}-note`} name="note" defaultValue={d("note")} /></Field>
      <label className="flex h-10 items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={venue ? venue.active : true} className="h-4 w-4 accent-bk-red" />Bật</label>
      <Button type="submit" variant={venue ? "secondary" : "primary"} disabled={pending}>{venue ? "Lưu" : "Thêm"}</Button>
      {(state.error || (state.ok && state.message)) && (
        <div className="sm:col-span-6">{state.error ? <Alert tone="danger">{state.error}</Alert> : <Alert tone="ok">{state.message}</Alert>}</div>
      )}
    </form>
  );
}
