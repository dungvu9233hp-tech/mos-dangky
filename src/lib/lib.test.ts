import { describe, expect, it } from "vitest";
import { fmtDate, fmtDateTime, fmtMoney, fmtSessionTime, fromLocalInput, publicSessionState, toLocalInput } from "./format";
import { extractRegCode, vietQrImageUrl } from "./vietqr";
import { signTicket, verifyTicket } from "./qr-token";
import { toActionError } from "./errors";
import { profileSchema, sessionSchema } from "./validators";

describe("format", () => {
  it("hiển thị theo giờ Việt Nam", () => {
    expect(fmtDateTime("2026-12-20T01:00:00Z")).toBe("20/12/2026 08:00");
    expect(fmtDate("2004-05-06")).toBe("06/05/2004");
    expect(fmtSessionTime("2026-12-19T01:00:00Z", "2026-12-19T01:50:00Z")).toBe("Thứ Bảy, 19/12/2026 · 08:00–08:50");
    expect(fmtMoney(800000)).toBe("800.000 đ");
  });
  it("chuyển đổi datetime-local hai chiều", () => {
    expect(fromLocalInput("2026-12-20T08:00")).toBe("2026-12-20T01:00:00.000Z");
    expect(toLocalInput("2026-12-20T01:00:00.000Z")).toBe("2026-12-20T08:00");
    expect(toLocalInput("2026-12-19T17:30:00.000Z")).toBe("2026-12-20T00:30");
  });
  it("trạng thái ca thi phía thí sinh", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const base = { status: "open", reg_opens_at: "2026-12-01T00:00:00Z", reg_closes_at: "2026-12-15T00:00:00Z", capacity: 30, seats_taken: 10 };
    expect(publicSessionState(base, now)).toMatchObject({ label: "Đang mở", canRegister: true });
    expect(publicSessionState({ ...base, seats_taken: 30 }, now)).toMatchObject({ label: "Hết chỗ", canWaitlist: true });
    expect(publicSessionState({ ...base, reg_opens_at: "2026-12-11T00:00:00Z" }, now).label).toBe("Sắp mở");
    expect(publicSessionState(base, new Date("2026-12-16T00:00:00Z")).label).toBe("Đã đóng");
    expect(publicSessionState({ ...base, status: "finalized" }, now).label).toBe("Đã đóng");
  });
});

describe("VietQR & mã chuyển khoản", () => {
  it("tạo URL ảnh QR", () => {
    const url = vietQrImageUrl({ bank_bin: "970436", account_no: "0011001234567", account_name: "CLB TIN HOC" }, 800000, "MOS ABC234");
    expect(url).toBe(
      "https://img.vietqr.io/image/970436-0011001234567-compact2.png?amount=800000&addInfo=MOS+ABC234&accountName=CLB+TIN+HOC",
    );
  });
  it("đọc mã từ nội dung chuyển khoản", () => {
    expect(extractRegCode("NGUYEN VAN A chuyen tien MOSABC234 FT123")).toBe("ABC234");
    expect(extractRegCode("mos abc234")).toBe("ABC234");
    expect(extractRegCode("MOS ABC1O0")).toBeNull(); // có ký tự 1, O, 0 không dùng
    expect(extractRegCode(null)).toBeNull();
  });
});

describe("chữ ký QR phiếu dự thi", () => {
  const secret = "x".repeat(32);
  const id = "4f1c2b8e-1234-4abc-9def-0123456789ab";
  it("ký và xác minh", () => {
    const t = signTicket(id, secret);
    expect(verifyTicket(t, secret)).toBe(id);
    expect(verifyTicket(t + "x", secret)).toBeNull();
    expect(verifyTicket(t, "y".repeat(32))).toBeNull();
    expect(verifyTicket("abc", secret)).toBeNull();
  });
});

describe("lỗi", () => {
  it("dịch mã lỗi SQL", () => {
    expect(toActionError({ code: "P0001", message: "FULL" })).toMatchObject({ code: "FULL", error: "Ca thi đã hết chỗ." });
    expect(toActionError({ code: "P0001", message: "BELOW_TAKEN", detail: "7" }).error).toContain("7 chỗ");
    expect(toActionError({ code: "42501", message: "permission denied" }).code).toBe("FORBIDDEN");
  });
});

describe("validators", () => {
  const ok = {
    full_name: " Nguyễn  Văn A ", dob: "2004-05-06", gender: "male", id_type: "cccd", id_number: "0012 0400 0001",
    id_issued_date: "", id_issued_place: "", phone: "091 234 5678", student_code: "20225001", school: "", class_name: "", consent: true,
  };
  it("hồ sơ hợp lệ được chuẩn hóa", () => {
    const r = profileSchema.parse(ok);
    expect(r.id_number).toBe("001204000001");
    expect(r.phone).toBe("0912345678");
  });
  it("bắt lỗi CCCD, SĐT, đồng ý", () => {
    const r = profileSchema.safeParse({ ...ok, id_number: "123", phone: "123", consent: false });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["id_number", "phone", "consent"]));
  });
  it("ca thi: hạn đóng phải trước giờ thi", () => {
    const base = {
      venue_id: "4f1c2b8e-1234-4abc-9def-0123456789ab", subject_ids: ["4f1c2b8e-1234-4abc-9def-0123456789ab"],
      date: "2026-12-20", start_time: "08:00", duration_min: 50, capacity: 30, fee: "",
      reg_opens_at: "2026-12-01T08:00", reg_closes_at: "2026-12-17T17:00", waitlist_enabled: true, note: "",
    };
    expect(sessionSchema.safeParse(base).success).toBe(true);
    expect(sessionSchema.safeParse({ ...base, reg_closes_at: "2026-12-20T09:00" }).success).toBe(false);
  });
});
