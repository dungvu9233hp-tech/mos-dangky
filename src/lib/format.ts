export const TZ = "Asia/Ho_Chi_Minh";

const dtf = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});
const df = new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
const tf = new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const wf = new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, weekday: "long" });

function toDate(d: Date | string): Date {
  return d instanceof Date ? d : new Date(d);
}

/** 15/12/2026 19:05 */
export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "";
  const p = Object.fromEntries(dtf.formatToParts(toDate(d)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** 15/12/2026 (chấp nhận Date hoặc chuỗi YYYY-MM-DD) */
export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, day] = d.split("-");
    return `${day}/${m}/${y}`;
  }
  const p = Object.fromEntries(df.formatToParts(toDate(d)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year}`;
}

export function fmtTime(d: Date | string): string {
  const p = Object.fromEntries(tf.formatToParts(toDate(d)).map((x) => [x.type, x.value]));
  return `${p.hour}:${p.minute}`;
}

export function fmtWeekday(d: Date | string): string {
  const w = wf.format(toDate(d));
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** "Thứ Bảy, 20/12/2026 · 08:00–08:50" */
export function fmtSessionTime(start: Date | string, end: Date | string): string {
  return `${fmtWeekday(start)}, ${fmtDate(start)} · ${fmtTime(start)}–${fmtTime(end)}`;
}

/** 800.000 đ */
export function fmtMoney(v: number | null | undefined): string {
  if (v == null) return "";
  return new Intl.NumberFormat("vi-VN").format(v) + " đ";
}

/** Chuỗi cho <input type="datetime-local"> theo giờ Việt Nam. */
export function toLocalInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(toDate(d)).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

/** Ngược lại: "2026-12-20T08:00" (giờ VN, UTC+7 cố định) -> ISO UTC. */
export function fromLocalInput(s: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) throw new Error("INVALID_INPUT");
  return new Date(`${s}:00+07:00`).toISOString();
}

export const REG_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "muted" | "info" }> = {
  held: { label: "Đang giữ chỗ", tone: "warn" },
  pending_review: { label: "Chờ duyệt", tone: "info" },
  confirmed: { label: "Đã xác nhận", tone: "ok" },
  expired: { label: "Hết hạn", tone: "muted" },
  cancelled: { label: "Đã hủy", tone: "muted" },
  rejected: { label: "Bị từ chối", tone: "danger" },
};

export const SESSION_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "muted" | "info" }> = {
  draft: { label: "Nháp", tone: "muted" },
  open: { label: "Đang mở", tone: "ok" },
  paused: { label: "Tạm khóa", tone: "warn" },
  closed: { label: "Đã đóng", tone: "muted" },
  finalized: { label: "Đã chốt", tone: "info" },
  cancelled: { label: "Đã hủy", tone: "danger" },
};

export const APP_LABEL: Record<string, string> = {
  word: "Word", excel: "Excel", powerpoint: "PowerPoint", outlook: "Outlook", access: "Access",
};
export const VERSION_LABEL: Record<string, string> = { "2016": "2016", "2019": "2019", "365": "365 Apps" };
export const LEVEL_LABEL: Record<string, string> = { specialist: "Specialist", expert: "Expert" };
export const ROLE_LABEL: Record<string, string> = {
  candidate: "Thí sinh", staff: "Cộng tác viên", admin: "Quản trị viên", super_admin: "Quản trị cấp cao",
};

/** Trạng thái hiển thị của ca thi cho thí sinh. */
export function publicSessionState(s: {
  status: string; reg_opens_at: Date | string; reg_closes_at: Date | string; capacity: number; seats_taken: number;
}, now = new Date()): { label: string; tone: "ok" | "warn" | "danger" | "muted" | "info"; canRegister: boolean; canWaitlist: boolean } {
  const opens = toDate(s.reg_opens_at), closes = toDate(s.reg_closes_at);
  if (s.status === "cancelled") return { label: "Đã hủy", tone: "danger", canRegister: false, canWaitlist: false };
  if (s.status === "finalized" || s.status === "closed" || now >= closes)
    return { label: "Đã đóng", tone: "muted", canRegister: false, canWaitlist: false };
  if (s.status === "paused") return { label: "Tạm khóa", tone: "warn", canRegister: false, canWaitlist: false };
  if (now < opens) return { label: "Sắp mở", tone: "info", canRegister: false, canWaitlist: false };
  if (s.seats_taken >= s.capacity) return { label: "Hết chỗ", tone: "danger", canRegister: false, canWaitlist: true };
  return { label: "Đang mở", tone: "ok", canRegister: true, canWaitlist: false };
}
