"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getViewer } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { processOutbox } from "@/lib/email/outbox";
import { AppError, toActionError, type ActionResult } from "@/lib/errors";
import { safeNext } from "@/lib/safe-next";
import { saveReceipt } from "@/lib/storage";
import { fieldErrors, profileSchema } from "@/lib/validators";

export type FormState = ActionResult & {
  fieldErrors?: Record<string, string>;
  message?: string;
  /** Giá trị vừa gửi – để form hiển thị lại khi có lỗi (React tự reset form sau action). */
  values?: Record<string, string>;
};

const UUID = /^[0-9a-f-]{36}$/i;

async function viewerOrThrow() {
  const v = await getViewer();
  if (!v) throw new AppError("AUTH_REQUIRED");
  return v;
}

function sendEmailsLater() {
  after(async () => {
    try {
      await processOutbox();
    } catch (e) {
      console.error("[outbox]", e);
    }
  });
}

export async function saveProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries(
    [...formData.entries()].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, String(v)]),
  );
  const parsed = profileSchema.safeParse({
    full_name: formData.get("full_name") ?? "",
    dob: formData.get("dob") ?? "",
    gender: formData.get("gender") ?? "",
    id_type: formData.get("id_type") ?? "cccd",
    id_number: formData.get("id_number") ?? "",
    id_issued_date: formData.get("id_issued_date") ?? "",
    id_issued_place: formData.get("id_issued_place") ?? "",
    phone: formData.get("phone") ?? "",
    student_code: formData.get("student_code") ?? "",
    school: formData.get("school") ?? "",
    class_name: formData.get("class_name") ?? "",
    consent: formData.get("consent") === "on",
  });
  if (!parsed.success) {
    return { ok: false, error: "Vui lòng kiểm tra các ô được đánh dấu.", fieldErrors: fieldErrors(parsed.error), values };
  }
  try {
    const v = await viewerOrThrow();
    await withUser(v.claims, (tx) => tx`select update_my_profile(${tx.json(parsed.data)})`);
  } catch (e) {
    return { ...toActionError(e), values };
  }
  const next = String(formData.get("next") ?? "");
  if (next) redirect(safeNext(next, "/"));
  refresh();
  return { ok: true, message: "Đã lưu hồ sơ." };
}

export async function reserveSlot(_prev: FormState, formData: FormData): Promise<FormState> {
  const sessionId = String(formData.get("session_id") ?? "");
  const subjectId = String(formData.get("subject_id") ?? "");
  if (!UUID.test(sessionId) || !UUID.test(subjectId)) return { ok: false, error: "Vui lòng chọn môn thi." };
  if (formData.get("confirm_no_change") !== "on") {
    return { ok: false, error: "Vui lòng xác nhận đã kiểm tra kỹ ca thi." };
  }
  let id: string;
  try {
    const v = await viewerOrThrow();
    const [r] = await withUser(v.claims, (tx) => tx`select id from reserve_slot(${sessionId}, ${subjectId})`);
    id = r.id;
  } catch (e) {
    return toActionError(e);
  }
  sendEmailsLater();
  redirect(`/dang-ky-cua-toi/${id}`);
}

export async function joinWaitlist(_prev: FormState, formData: FormData): Promise<FormState> {
  const sessionId = String(formData.get("session_id") ?? "");
  const subjectId = String(formData.get("subject_id") ?? "");
  if (!UUID.test(sessionId) || !UUID.test(subjectId)) return { ok: false, error: "Vui lòng chọn môn thi." };
  try {
    const v = await viewerOrThrow();
    await withUser(v.claims, (tx) => tx`select join_waitlist(${sessionId}, ${subjectId})`);
  } catch (e) {
    return toActionError(e);
  }
  redirect("/dang-ky-cua-toi?waitlist=1");
}

export async function leaveWaitlist(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const v = await getViewer();
  if (!v || !UUID.test(id)) return;
  await withUser(v.claims, (tx) => tx`select leave_waitlist(${id})`).catch(() => {});
  refresh();
}

export async function cancelHold(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return { ok: false, error: "Dữ liệu không hợp lệ." };
  try {
    const v = await viewerOrThrow();
    await withUser(v.claims, (tx) => tx`select cancel_my_registration(${id})`);
  } catch (e) {
    return toActionError(e);
  }
  sendEmailsLater();
  refresh();
  return { ok: true, message: "Đã hủy đăng ký." };
}

export async function uploadReceipt(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const file = formData.get("receipt");
  if (!UUID.test(id)) return { ok: false, error: "Dữ liệu không hợp lệ." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Vui lòng chọn ảnh biên lai." };
  try {
    const v = await viewerOrThrow();
    const path = await saveReceipt(v.profile.id, file);
    await withUser(v.claims, (tx) => tx`select submit_receipt(${id}, ${path})`);
  } catch (e) {
    return toActionError(e);
  }
  refresh();
  return { ok: true, message: "Đã gửi biên lai. CLB sẽ kiểm tra và xác nhận." };
}
