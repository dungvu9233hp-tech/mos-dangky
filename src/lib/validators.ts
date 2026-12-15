import { z } from "zod";

const trimmed = z.string().trim();
const optionalText = trimmed.max(200).optional().or(z.literal("")).transform((v) => v || "");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ");

export const profileSchema = z
  .object({
    full_name: trimmed.min(2, "Nhập họ tên").max(100),
    dob: isoDate,
    gender: z.enum(["male", "female"], { message: "Chọn giới tính" }),
    id_type: z.enum(["cccd", "passport"]),
    id_number: trimmed
      .transform((v) => v.replace(/\s/g, "").toUpperCase())
      .pipe(z.string().regex(/^(\d{12}|[A-Z0-9]{6,12})$/, "CCCD gồm đúng 12 chữ số")),
    id_issued_date: isoDate.optional().or(z.literal("")).transform((v) => v || ""),
    id_issued_place: optionalText,
    phone: trimmed
      .transform((v) => v.replace(/[\s.-]/g, ""))
      .pipe(z.string().regex(/^0\d{9}$/, "Số điện thoại gồm 10 số, bắt đầu bằng 0")),
    student_code: trimmed.regex(/^\d{6,10}$/, "MSSV gồm 6–10 chữ số"),
    school: optionalText,
    class_name: optionalText,
    consent: z.boolean().refine((v) => v, "Bạn cần đồng ý để tiếp tục"),
  })
  .superRefine((v, ctx) => {
    if (v.id_type === "cccd" && !/^\d{12}$/.test(v.id_number)) {
      ctx.addIssue({ code: "custom", path: ["id_number"], message: "CCCD gồm đúng 12 chữ số" });
    }
    if (v.id_type === "passport" && !/^[A-Z0-9]{6,12}$/.test(v.id_number)) {
      ctx.addIssue({ code: "custom", path: ["id_number"], message: "Số hộ chiếu không hợp lệ" });
    }
  });

export type ProfileInput = z.infer<typeof profileSchema>;

const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Thời gian không hợp lệ");

export const sessionSchema = z
  .object({
    venue_id: z.string().uuid("Chọn phòng thi"),
    subject_ids: z.array(z.string().uuid()).min(1, "Chọn ít nhất một môn"),
    date: isoDate,
    start_time: z.string().regex(/^\d{2}:\d{2}$/),
    duration_min: z.coerce.number().int().min(15).max(300),
    capacity: z.coerce.number().int().min(0).max(1000),
    fee: z.union([z.literal(""), z.coerce.number().int().min(0)]).optional(),
    reg_opens_at: localDateTime,
    reg_closes_at: localDateTime,
    waitlist_enabled: z.boolean(),
    note: optionalText,
  })
  .superRefine((v, ctx) => {
    const start = new Date(`${v.date}T${v.start_time}:00+07:00`);
    const opens = new Date(`${v.reg_opens_at}:00+07:00`);
    const closes = new Date(`${v.reg_closes_at}:00+07:00`);
    if (closes <= opens) ctx.addIssue({ code: "custom", path: ["reg_closes_at"], message: "Phải sau thời điểm mở" });
    if (closes > start) ctx.addIssue({ code: "custom", path: ["reg_closes_at"], message: "Phải trước giờ thi" });
  });

export type SessionInput = z.infer<typeof sessionSchema>;

export const subjectSchema = z.object({
  code: trimmed.min(2).max(30),
  name: trimmed.min(2).max(120),
  app: z.enum(["word", "excel", "powerpoint", "outlook", "access"]),
  version: z.enum(["2016", "2019", "365"]),
  level: z.enum(["specialist", "expert"]),
  default_fee: z.coerce.number().int().min(0),
  requires_subject_id: z.string().uuid().optional().or(z.literal("")),
  active: z.boolean(),
  sort_order: z.coerce.number().int().default(0),
});

export const venueSchema = z.object({
  name: trimmed.min(1).max(100),
  building: optionalText,
  max_capacity: z.coerce.number().int().min(1).max(1000),
  note: optionalText,
  active: z.boolean(),
});

/** Gom lỗi zod theo tên trường để hiển thị dưới ô nhập. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
