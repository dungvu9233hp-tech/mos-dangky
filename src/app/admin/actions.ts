"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getViewer, hasRole } from "@/lib/auth";
import { withUser, type Tx } from "@/lib/db";
import { processOutbox } from "@/lib/email/outbox";
import { AppError, toActionError, type ActionResult } from "@/lib/errors";
import { fromLocalInput } from "@/lib/format";
import { env } from "@/lib/env";
import { verifyTicket } from "@/lib/qr-token";
import { fieldErrors, profileSchema, sessionSchema, subjectSchema, venueSchema } from "@/lib/validators";

export type AdminState = ActionResult<unknown> & {
  message?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

const UUID = /^[0-9a-f-]{36}$/i;

/** Chạy thao tác quản trị với quyền người dùng hiện tại; hàm SQL tự kiểm tra vai trò. */
async function run<T>(fn: (tx: Tx) => Promise<T>, opts: { emails?: boolean } = {}): Promise<T> {
  const v = await getViewer();
  if (!v || !hasRole(v.profile, "staff")) throw new AppError("FORBIDDEN");
  const out = await withUser(v.claims, fn);
  if (opts.emails) {
    after(async () => {
      try {
        await processOutbox();
      } catch (e) {
        console.error("[outbox]", e);
      }
    });
  }
  return out;
}

function str(fd: FormData, k: string) {
  return String(fd.get(k) ?? "").trim();
}

function uuidOf(fd: FormData, k: string) {
  const v = str(fd, k);
  if (!UUID.test(v)) throw new AppError("INVALID_INPUT");
  return v;
}

function formValues(fd: FormData) {
  return Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, String(v)]));
}

// ---------------------------------------------------------------- slot & ca thi

export async function setCapacity(sessionId: string, capacity: number, version: number): Promise<AdminState> {
  try {
    if (!UUID.test(sessionId) || !Number.isInteger(capacity)) throw new AppError("INVALID_INPUT");
    const [s] = await run((tx) => tx`select capacity, seats_taken, version from admin_set_capacity(${sessionId}, ${capacity}, ${version})`, { emails: true });
    refresh();
    return { ok: true, data: s, message: `Đã lưu: ${s.capacity} slot` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function bulkCapacity(ids: string[], mode: "set" | "delta", value: number, apply: boolean): Promise<AdminState> {
  try {
    if (!ids.length || ids.some((x) => !UUID.test(x)) || !Number.isInteger(value)) throw new AppError("INVALID_INPUT");
    const rows = await run(
      (tx) => tx`select * from admin_bulk_capacity(${ids}::uuid[], ${mode}, ${value}, ${apply})`,
      { emails: apply },
    );
    if (apply) refresh();
    return { ok: true, data: rows.map((r) => ({ ...r })), message: apply ? `Đã cập nhật ${rows.length} ca thi` : undefined };
  } catch (e) {
    return toActionError(e);
  }
}

export async function setSessionStatus(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const id = uuidOf(fd, "id");
    const status = str(fd, "status");
    const reason = str(fd, "reason") || null;
    if (status === "finalized") {
      await run((tx) => tx`select admin_finalize_session(${id})`);
    } else if (status === "unfinalize") {
      await run((tx) => tx`select admin_unfinalize_session(${id}, ${reason})`);
    } else {
      await run((tx) => tx`select admin_set_session_status(${id}, ${status}, ${reason})`, { emails: true });
    }
    refresh();
    return { ok: true, message: "Đã cập nhật trạng thái ca thi." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveSession(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const values = formValues(fd);
  const parsed = sessionSchema.safeParse({
    ...values,
    subject_ids: fd.getAll("subject_ids").map(String),
    waitlist_enabled: fd.get("waitlist_enabled") === "on",
  });
  if (!parsed.success) return { ok: false, error: "Vui lòng kiểm tra các ô được đánh dấu.", fieldErrors: fieldErrors(parsed.error), values };
  const d = parsed.data;
  const id = str(fd, "id");
  let savedId: string;
  try {
    const starts = new Date(`${d.date}T${d.start_time}:00+07:00`);
    const payload = {
      venue_id: d.venue_id,
      subject_ids: d.subject_ids,
      starts_at: starts.toISOString(),
      ends_at: new Date(starts.getTime() + d.duration_min * 60_000).toISOString(),
      capacity: d.capacity,
      fee: d.fee === "" || d.fee === undefined ? "" : String(d.fee),
      reg_opens_at: fromLocalInput(d.reg_opens_at),
      reg_closes_at: fromLocalInput(d.reg_closes_at),
      waitlist_enabled: d.waitlist_enabled,
      note: d.note,
    };
    const [s] = await run((tx) => tx`select id from admin_save_session(${id && UUID.test(id) ? id : null}, ${tx.json(payload)})`);
    savedId = s.id;
  } catch (e) {
    return { ...toActionError(e), values };
  }
  redirect(`/admin/ca-thi/${savedId}?saved=1`);
}

// ---------------------------------------------------------------- đăng ký & thanh toán

export async function reviewPayment(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const id = uuidOf(fd, "id");
    const approve = str(fd, "decision") === "approve";
    const reason = str(fd, "reason") || null;
    await run((tx) => tx`select admin_review_payment(${id}, ${approve}, ${reason})`, { emails: true });
    refresh();
    return { ok: true, message: approve ? "Đã xác nhận thanh toán." : "Đã từ chối." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function cancelRegistration(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const id = uuidOf(fd, "id");
    await run((tx) => tx`select admin_cancel_registration(${id}, ${str(fd, "reason")})`, { emails: true });
    refresh();
    return { ok: true, message: "Đã hủy đăng ký." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function moveRegistration(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const id = uuidOf(fd, "id");
    const sessionId = uuidOf(fd, "session_id");
    await run((tx) => tx`select admin_move_registration(${id}, ${sessionId})`, { emails: true });
    refresh();
    return { ok: true, message: "Đã chuyển ca." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveNote(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    await run((tx) => tx`select admin_set_note(${uuidOf(fd, "id")}, ${str(fd, "note")})`);
    refresh();
    return { ok: true, message: "Đã lưu ghi chú." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function recordRefund(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const amount = Number(str(fd, "amount").replace(/\D/g, ""));
    await run((tx) => tx`select admin_record_refund(${uuidOf(fd, "payment_id")}, ${amount}, ${str(fd, "note")})`);
    refresh();
    return { ok: true, message: "Đã ghi nhận hoàn phí." };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createRegistration(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const values = formValues(fd);
  let id: string;
  try {
    const [sessionId, subjectId] = str(fd, "target").split(":");
    if (!UUID.test(sessionId ?? "") || !UUID.test(subjectId ?? "")) throw new AppError("INVALID_INPUT");
    const [r] = await run(
      (tx) => tx`select id from admin_create_registration(${str(fd, "email")}, ${sessionId}, ${subjectId}, ${str(fd, "note") || null})`,
      { emails: true },
    );
    id = r.id;
  } catch (e) {
    return { ...toActionError(e), values };
  }
  redirect(`/admin/dang-ky/${id}`);
}

export async function adminUpdateProfile(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const values = formValues(fd);
  const parsed = profileSchema.safeParse({ ...values, consent: true });
  if (!parsed.success) return { ok: false, error: "Vui lòng kiểm tra các ô được đánh dấu.", fieldErrors: fieldErrors(parsed.error), values };
  try {
    const { consent, ...data } = parsed.data;
    void consent; // admin sửa hộ – không đổi trạng thái đồng ý của thí sinh
    await run((tx) => tx`select admin_update_profile(${uuidOf(fd, "user_id")}, ${tx.json(data)})`);
    refresh();
    return { ok: true, message: "Đã cập nhật hồ sơ thí sinh." };
  } catch (e) {
    return { ...toActionError(e), values };
  }
}

// ---------------------------------------------------------------- check-in

export async function checkIn(regId: string, attendance: "present" | "absent"): Promise<AdminState> {
  try {
    if (!UUID.test(regId)) throw new AppError("INVALID_INPUT");
    await run((tx) => tx`select check_in(${regId}, ${attendance})`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

/** Quét QR / nhập mã: trả về đăng ký tương ứng trong ca đang check-in. */
export async function lookupTicket(sessionId: string, input: string): Promise<AdminState> {
  try {
    const raw = input.trim();
    const regId = verifyTicket(raw, env().QR_HMAC_SECRET);
    const code = regId ? null : raw.toUpperCase().replace(/^MOS\s*/, "");
    const rows = await run(
      (tx) => tx`
        select r.id, r.code, r.status, r.session_id, r.attendance, p.full_name, p.dob, p.id_number, sj.name as subject_name
        from registrations r join profiles p on p.id = r.user_id join subjects sj on sj.id = r.subject_id
        where ${regId ? tx`r.id = ${regId}` : tx`r.code = ${code}`}`,
    );
    const r = rows[0];
    if (!r) return { ok: false, error: "Không tìm thấy đăng ký với mã này." };
    if (r.session_id !== sessionId) return { ok: false, error: `Mã ${r.code} (${r.full_name}) không thuộc ca thi này.` };
    if (r.status !== "confirmed") return { ok: false, error: `Đăng ký ${r.code} chưa được xác nhận.` };
    return { ok: true, data: { ...r } };
  } catch (e) {
    return toActionError(e);
  }
}

// ---------------------------------------------------------------- danh mục, tài khoản, cấu hình

export async function saveSubject(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const values = formValues(fd);
  const parsed = subjectSchema.safeParse({ ...values, active: fd.get("active") === "on" });
  if (!parsed.success) return { ok: false, error: "Dữ liệu môn thi chưa hợp lệ.", fieldErrors: fieldErrors(parsed.error), values };
  try {
    const id = str(fd, "id");
    await run((tx) => tx`select admin_save_subject(${UUID.test(id) ? id : null}, ${tx.json({ ...parsed.data, requires_subject_id: parsed.data.requires_subject_id ?? "" })})`);
    refresh();
    return { ok: true, message: "Đã lưu môn thi." };
  } catch (e) {
    return { ...toActionError(e), values };
  }
}

export async function saveVenue(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const values = formValues(fd);
  const parsed = venueSchema.safeParse({ ...values, active: fd.get("active") === "on" });
  if (!parsed.success) return { ok: false, error: "Dữ liệu phòng thi chưa hợp lệ.", fieldErrors: fieldErrors(parsed.error), values };
  try {
    const id = str(fd, "id");
    await run((tx) => tx`select admin_save_venue(${UUID.test(id) ? id : null}, ${tx.json(parsed.data)})`);
    refresh();
    return { ok: true, message: "Đã lưu phòng thi." };
  } catch (e) {
    return { ...toActionError(e), values };
  }
}

export async function setRole(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    await run((tx) => tx`select admin_set_role(${str(fd, "email")}, ${str(fd, "role")})`);
    refresh();
    return { ok: true, message: "Đã cập nhật quyền." };
  } catch (e) {
    return toActionError(e);
  }
}

const SETTING_KEYS = [
  "club", "bank", "announcement", "guide_markdown", "hold_minutes", "waitlist_hold_hours",
  "allowed_email_domains", "registration_close_days", "export_columns",
] as const;

export async function saveSetting(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const key = str(fd, "key") as (typeof SETTING_KEYS)[number];
    if (!SETTING_KEYS.includes(key)) throw new AppError("INVALID_INPUT");
    let value: unknown;
    switch (key) {
      case "club":
        value = { name: str(fd, "name") || "CLB", email: str(fd, "email"), phone: str(fd, "phone"), facebook: str(fd, "facebook"), address: str(fd, "address") };
        break;
      case "bank":
        if (str(fd, "bank_bin") && !/^\d{6}$/.test(str(fd, "bank_bin"))) return { ok: false, error: "Mã BIN ngân hàng gồm 6 chữ số." };
        value = { bank_bin: str(fd, "bank_bin"), bank_name: str(fd, "bank_name"), account_no: str(fd, "account_no").replace(/\s/g, ""), account_name: str(fd, "account_name").toUpperCase() };
        break;
      case "announcement":
        value = { enabled: fd.get("enabled") === "on", text: str(fd, "text") };
        break;
      case "guide_markdown":
        value = String(fd.get("guide_markdown") ?? "");
        break;
      case "hold_minutes":
      case "waitlist_hold_hours":
      case "registration_close_days":
        value = Number(str(fd, "value"));
        if (!Number.isInteger(value) || (value as number) < 1) throw new AppError("INVALID_INPUT");
        break;
      case "allowed_email_domains":
        value = str(fd, "value").split(/[\s,;]+/).map((d) => d.replace(/^@/, "").toLowerCase()).filter(Boolean);
        break;
      case "export_columns":
        value = fd.getAll("columns").map(String);
        break;
    }
    await run((tx) => tx`select admin_set_setting(${key}, ${tx.json(value as never)})`);
    refresh();
    return { ok: true, message: "Đã lưu cấu hình." };
  } catch (e) {
    return toActionError(e);
  }
}

// ---------------------------------------------------------------- tài khoản thí sinh (đăng nhập mật khẩu)

function tempPassword(): string {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const s = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `Mos-${s.slice(0, 5)}-${s.slice(5)}`;
}

/** Cấp mật khẩu tạm cho thí sinh quên mật khẩu (hiện một lần cho admin đọc cho thí sinh). */
export async function resetCandidatePassword(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const userId = uuidOf(fd, "user_id");
    if (env().AUTH_MODE !== "supabase") throw new AppError("INVALID_STATE");
    await run((tx) => tx`select admin_authorize_password_reset(${userId})`);
    const password = tempPassword();
    const { supabaseAdmin } = await import("@/lib/supabase/admin");
    const { error } = await supabaseAdmin().auth.admin.updateUserById(userId, { password, email_confirm: true });
    if (error) throw error;
    return { ok: true, data: { password }, message: "Đã cấp mật khẩu tạm." };
  } catch (e) {
    return toActionError(e);
  }
}

/** Thu hồi tài khoản bị người khác dùng email (chủ thật xuất trình thẻ SV). */
export async function revokeCandidateAccount(_prev: AdminState, fd: FormData): Promise<AdminState> {
  try {
    const userId = uuidOf(fd, "user_id");
    await run((tx) => tx`select admin_prepare_revoke(${userId}, ${str(fd, "reason")})`);
    if (env().AUTH_MODE === "supabase") {
      const { supabaseAdmin } = await import("@/lib/supabase/admin");
      const { error } = await supabaseAdmin().auth.admin.deleteUser(userId);
      if (error) throw error;
    } else {
      const { db } = await import("@/lib/db");
      await db()`delete from auth.users where id = ${userId}`;
    }
  } catch (e) {
    return toActionError(e);
  }
  redirect("/admin/tai-khoan-thi-sinh?revoked=1");
}
