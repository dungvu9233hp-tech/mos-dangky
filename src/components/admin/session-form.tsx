"use client";
import { useActionState, useState } from "react";
import { saveSession, type AdminState } from "@/app/admin/actions";
import { LEVEL_LABEL } from "@/lib/format";
import { Alert, Button, Field, Input, Select, Textarea } from "../ui";

export interface SessionFormDefaults {
  id?: string;
  venue_id: string;
  subject_ids: string[];
  date: string;
  start_time: string;
  duration_min: number;
  capacity: number;
  fee: string;
  reg_opens_at: string;
  reg_closes_at: string;
  waitlist_enabled: boolean;
  note: string;
}

function closeBefore(date: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return `${d.toISOString().slice(0, 10)}T23:59`;
}

export function SessionForm({
  defaults,
  venues,
  subjects,
  closeDays,
  editing,
}: {
  defaults: SessionFormDefaults;
  venues: { id: string; name: string; building: string | null; max_capacity: number; active: boolean }[];
  subjects: { id: string; name: string; level: string; active: boolean }[];
  closeDays: number;
  editing: boolean;
}) {
  const [state, action, pending] = useActionState<AdminState, FormData>(saveSession, { ok: false });
  const v = state.values;
  const fe = state.fieldErrors ?? {};
  const [closeTouched, setCloseTouched] = useState(editing);
  const [closeAt, setCloseAt] = useState(v?.reg_closes_at ?? defaults.reg_closes_at);
  const [venueId, setVenueId] = useState(v?.venue_id ?? defaults.venue_id);
  const venue = venues.find((x) => x.id === venueId);

  return (
    <form action={action} className="space-y-5" key={v ? JSON.stringify(v) : "init"}>
      {defaults.id && <input type="hidden" name="id" value={defaults.id} />}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Môn thi trong ca <span className="text-bk-red">*</span></legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {subjects.filter((s) => s.active || defaults.subject_ids.includes(s.id)).map((s) => (
            <label key={s.id} className="flex items-center gap-2 rounded border border-line px-3 py-2 text-sm">
              <input type="checkbox" name="subject_ids" value={s.id} defaultChecked={defaults.subject_ids.includes(s.id)} className="h-4 w-4 accent-bk-red" />
              {s.name} <span className="text-xs text-ink-2">({LEVEL_LABEL[s.level]})</span>
            </label>
          ))}
        </div>
        {fe.subject_ids && <p className="mt-1 text-xs text-danger">{fe.subject_ids}</p>}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Ngày thi" htmlFor="date" required error={fe.date}>
          <Input
            id="date"
            name="date"
            type="date"
            defaultValue={v?.date ?? defaults.date}
            onChange={(e) => !closeTouched && setCloseAt(closeBefore(e.target.value, closeDays))}
          />
        </Field>
        <Field label="Giờ bắt đầu" htmlFor="start_time" required error={fe.start_time}>
          <Input id="start_time" name="start_time" type="time" defaultValue={v?.start_time ?? defaults.start_time} />
        </Field>
        <Field label="Thời lượng (phút)" htmlFor="duration_min" required error={fe.duration_min}>
          <Input id="duration_min" name="duration_min" type="number" min={15} defaultValue={v?.duration_min ?? defaults.duration_min} />
        </Field>
        <Field label="Phòng thi" htmlFor="venue_id" required error={fe.venue_id}>
          <Select id="venue_id" name="venue_id" value={venueId} onChange={(e) => setVenueId(e.target.value)}>
            <option value="">Chọn phòng…</option>
            {venues.filter((x) => x.active || x.id === defaults.venue_id).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}{x.building ? ` · ${x.building}` : ""} (tối đa {x.max_capacity})
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Field
          label="Số slot"
          htmlFor="capacity"
          required
          error={fe.capacity}
          hint={editing ? "Đổi slot ở bảng Ca thi & Slot" : venue ? `Phòng tối đa ${venue.max_capacity}` : undefined}
        >
          <Input id="capacity" name="capacity" type="number" min={0} defaultValue={v?.capacity ?? defaults.capacity} readOnly={editing} />
        </Field>
        <Field label="Lệ phí riêng (đ)" htmlFor="fee" hint="Để trống: dùng lệ phí của môn" error={fe.fee}>
          <Input id="fee" name="fee" inputMode="numeric" defaultValue={v?.fee ?? defaults.fee} />
        </Field>
        <Field label="Mở đăng ký" htmlFor="reg_opens_at" required error={fe.reg_opens_at}>
          <Input id="reg_opens_at" name="reg_opens_at" type="datetime-local" defaultValue={v?.reg_opens_at ?? defaults.reg_opens_at} />
        </Field>
        <Field label="Đóng đăng ký" htmlFor="reg_closes_at" required error={fe.reg_closes_at} hint={`Gợi ý: trước ngày thi ${closeDays} ngày`}>
          <Input
            id="reg_closes_at"
            name="reg_closes_at"
            type="datetime-local"
            value={closeAt}
            onChange={(e) => { setCloseTouched(true); setCloseAt(e.target.value); }}
          />
        </Field>
      </div>

      <Field label="Ghi chú hiển thị cho thí sinh" htmlFor="note">
        <Textarea id="note" name="note" rows={2} defaultValue={v?.note ?? defaults.note} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="waitlist_enabled" defaultChecked={v ? v.waitlist_enabled === "on" : defaults.waitlist_enabled} className="h-4 w-4 accent-bk-red" />
        Cho phép danh sách chờ khi hết slot
      </label>

      <div className="flex justify-end gap-2">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Đang lưu…" : editing ? "Lưu thay đổi" : "Tạo ca thi (nháp)"}
        </Button>
      </div>
    </form>
  );
}
