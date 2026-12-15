import "server-only";
import ExcelJS from "exceljs";
import type { ExportColumn, ExportRow } from "./export-columns";

/** Danh sách thí sinh của một hoặc nhiều ca để gửi IIG. Số giấy tờ luôn ở dạng chữ (giữ số 0 đầu). */
export async function buildWorkbook(opts: {
  title: string;
  subtitle: string;
  columns: ExportColumn[];
  rows: ExportRow[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MOS registration";
  wb.created = new Date();
  const ws = wb.addWorksheet("Danh sách", { views: [{ state: "frozen", ySplit: 4 }] });
  const cols = [{ header: "STT", width: 6 }, ...opts.columns.map((c) => ({ header: c.header, width: c.width }))];
  ws.columns = cols.map((c) => ({ width: c.width }));

  ws.mergeCells(1, 1, 1, cols.length);
  ws.getCell(1, 1).value = opts.title;
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.mergeCells(2, 1, 2, cols.length);
  ws.getCell(2, 1).value = opts.subtitle;
  ws.getCell(2, 1).font = { italic: true, color: { argb: "FF57606A" } };

  const header = ws.getRow(4);
  cols.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB3122A" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
  });
  header.height = 30;

  opts.rows.forEach((r, idx) => {
    const row = ws.getRow(5 + idx);
    row.getCell(1).value = idx + 1;
    opts.columns.forEach((c, i) => {
      const cell = row.getCell(i + 2);
      const v = c.value(r);
      cell.value = v;
      if (typeof v === "string") cell.numFmt = "@";
      cell.border = { top: { style: "hair" }, bottom: { style: "hair" }, left: { style: "hair" }, right: { style: "hair" } };
    });
  });
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: cols.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
