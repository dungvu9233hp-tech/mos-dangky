import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import ExcelJS from "exceljs";
import { buildWorkbook } from "./excel";
import { resolveColumns, type ExportRow } from "./export-columns";
import { renderTicketPdf } from "./ticket-pdf";
import { writeFileSync, mkdirSync } from "node:fs";

const row: ExportRow = {
  code: "ABC234", status: "confirmed", full_name: "Trần Thị Bích Ngọc", dob: "2004-05-06", gender: "female",
  id_type: "cccd", id_number: "001204000001", id_issued_date: null, id_issued_place: null, phone: "0912345678",
  email: "ngoc.ttb225001@sis.hust.edu.vn", student_code: "20225001", school: "Trường CNTT&TT", class_name: "IT1-01",
  subject_code: "EXCEL-365", subject_name: "Excel 365 Apps", app: "excel", version: "365", level: "specialist",
  starts_at: "2026-12-19T01:00:00Z", ends_at: "2026-12-19T01:50:00Z", venue_name: "P.301", building: "D9",
  fee: 800000, attendance: null,
};

describe("xuất Excel", () => {
  it("giữ số 0 đầu của CCCD, đúng cột, ngày giờ VN", async () => {
    const buf = await buildWorkbook({ title: "DS", subtitle: "x", columns: resolveColumns(null), rows: [row] });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Danh sách")!;
    const headers = (ws.getRow(4).values as string[]).slice(1);
    expect(headers.slice(0, 3)).toEqual(["STT", "Họ và tên", "Ngày sinh"]);
    const data = ws.getRow(5);
    const idCol = headers.indexOf("Số CCCD/Hộ chiếu") + 1;
    expect(data.getCell(idCol).value).toBe("001204000001");
    expect(data.getCell(headers.indexOf("Giờ thi") + 1).value).toBe("08:00–08:50");
    expect(data.getCell(headers.indexOf("Ngày thi") + 1).value).toBe("19/12/2026");
  });
  it("cột tùy chọn theo cấu hình", () => {
    expect(resolveColumns(["email", "nope", "code"]).map((c) => c.key)).toEqual(["email", "code"]);
  });
});

describe("phiếu dự thi PDF", () => {
  it("tạo PDF có tiếng Việt", async () => {
    const pdf = await renderTicketPdf({
      clubName: "CLB Tin học", code: "ABC234", token: "id.sig", fullName: row.full_name!, dob: row.dob, gender: "female",
      idType: "cccd", idNumber: row.id_number!, studentCode: row.student_code, subject: "Excel 365 Apps (Specialist)",
      startsAt: row.starts_at, endsAt: row.ends_at, venue: "P.301 – D9", fee: 800000,
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(10_000);
    mkdirSync(".data", { recursive: true });
    writeFileSync(".data/ticket-sample.pdf", pdf);
  }, 30_000);
});
