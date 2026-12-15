import { connection } from "next/server";
import { getViewer, hasRole } from "@/lib/auth";
import { buildWorkbook } from "@/lib/excel";
import { resolveColumns, type ExportRow } from "@/lib/export-columns";
import { fmtDate } from "@/lib/format";
import { exportRows } from "@/lib/queries/admin";
import { getSettings } from "@/lib/queries/settings";

/** GET /api/export?session=<id>[,<id>…] – danh sách thí sinh đã xác nhận, định dạng .xlsx */
export async function GET(request: Request) {
  await connection();
  const v = await getViewer();
  if (!v || !hasRole(v.profile, "admin")) return new Response("Forbidden", { status: 403 });
  const ids = (new URL(request.url).searchParams.get("session") ?? "").split(",").filter(Boolean);
  const rows = (await exportRows(v.claims, ids)) as unknown as ExportRow[];
  const settings = await getSettings();
  const first = rows[0];
  const title = `DANH SÁCH THÍ SINH DỰ THI MOS – ${settings.club.name.toUpperCase()}`;
  const subtitle = first
    ? `Ngày thi ${fmtDate(first.starts_at as Date)} · ${rows.length} thí sinh · xuất lúc ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
    : "Không có thí sinh đã xác nhận";
  const buf = await buildWorkbook({ title, subtitle, columns: resolveColumns(settings.export_columns), rows });
  const name = `danh-sach-mos-${first ? fmtDate(first.starts_at as Date).split("/").reverse().join("") : "trong"}.xlsx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
