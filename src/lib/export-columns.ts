import { APP_LABEL, LEVEL_LABEL, VERSION_LABEL, fmtDate, fmtTime } from "./format";

export interface ExportRow {
  code: string;
  status: string;
  full_name: string | null;
  dob: string | null;
  gender: string | null;
  id_type: string;
  id_number: string | null;
  id_issued_date: string | null;
  id_issued_place: string | null;
  phone: string | null;
  email: string;
  student_code: string | null;
  school: string | null;
  class_name: string | null;
  subject_code: string;
  subject_name: string;
  app: string;
  version: string;
  level: string;
  starts_at: Date | string;
  ends_at: Date | string;
  venue_name: string;
  building: string | null;
  fee: number;
  attendance: string | null;
}

export interface ExportColumn {
  key: string;
  header: string;
  width: number;
  value: (r: ExportRow) => string | number;
}

/** Các cột có thể xuất. Thứ tự & lựa chọn cấu hình trong Cấu hình (khóa export_columns) để khớp mẫu IIG. */
export const EXPORT_COLUMNS: ExportColumn[] = [
  { key: "full_name", header: "Họ và tên", width: 26, value: (r) => r.full_name ?? "" },
  { key: "dob", header: "Ngày sinh", width: 12, value: (r) => fmtDate(r.dob) },
  { key: "gender", header: "Giới tính", width: 9, value: (r) => (r.gender === "male" ? "Nam" : r.gender === "female" ? "Nữ" : "") },
  { key: "id_type", header: "Loại giấy tờ", width: 12, value: (r) => (r.id_type === "passport" ? "Hộ chiếu" : "CCCD") },
  { key: "id_number", header: "Số CCCD/Hộ chiếu", width: 18, value: (r) => r.id_number ?? "" },
  { key: "id_issued_date", header: "Ngày cấp", width: 12, value: (r) => fmtDate(r.id_issued_date) },
  { key: "id_issued_place", header: "Nơi cấp", width: 22, value: (r) => r.id_issued_place ?? "" },
  { key: "subject_name", header: "Môn thi", width: 24, value: (r) => r.subject_name },
  { key: "subject_code", header: "Mã môn", width: 12, value: (r) => r.subject_code },
  { key: "app", header: "Ứng dụng", width: 12, value: (r) => APP_LABEL[r.app] ?? r.app },
  { key: "version", header: "Phiên bản", width: 10, value: (r) => VERSION_LABEL[r.version] ?? r.version },
  { key: "level", header: "Cấp độ", width: 11, value: (r) => LEVEL_LABEL[r.level] ?? r.level },
  { key: "exam_date", header: "Ngày thi", width: 12, value: (r) => fmtDate(r.starts_at as Date) },
  { key: "exam_time", header: "Giờ thi", width: 13, value: (r) => `${fmtTime(r.starts_at)}–${fmtTime(r.ends_at)}` },
  { key: "venue", header: "Phòng thi", width: 18, value: (r) => r.venue_name + (r.building ? ` (${r.building})` : "") },
  { key: "student_code", header: "MSSV", width: 12, value: (r) => r.student_code ?? "" },
  { key: "school", header: "Trường/Khoa", width: 20, value: (r) => r.school ?? "" },
  { key: "class_name", header: "Lớp", width: 14, value: (r) => r.class_name ?? "" },
  { key: "phone", header: "Số điện thoại", width: 13, value: (r) => r.phone ?? "" },
  { key: "email", header: "Email", width: 30, value: (r) => r.email },
  { key: "code", header: "Mã đăng ký", width: 11, value: (r) => r.code },
  { key: "fee", header: "Lệ phí (đ)", width: 12, value: (r) => r.fee },
  { key: "attendance", header: "Điểm danh", width: 11, value: (r) => (r.attendance === "present" ? "Có mặt" : r.attendance === "absent" ? "Vắng" : "") },
];

export const DEFAULT_EXPORT_KEYS = [
  "full_name", "dob", "gender", "id_type", "id_number", "subject_name", "version", "exam_date", "exam_time",
  "venue", "student_code", "phone", "email", "code",
];

export function resolveColumns(keys: unknown): ExportColumn[] {
  const list = Array.isArray(keys) && keys.length ? (keys as string[]) : DEFAULT_EXPORT_KEYS;
  const byKey = new Map(EXPORT_COLUMNS.map((c) => [c.key, c]));
  const cols = list.map((k) => byKey.get(k)).filter((c): c is ExportColumn => Boolean(c));
  return cols.length ? cols : DEFAULT_EXPORT_KEYS.map((k) => byKey.get(k)!);
}
