import Link from "next/link";
import type { AdminRegRow } from "@/lib/queries/admin";
import { REG_STATUS, fmtDateTime, fmtSessionTime } from "@/lib/format";
import { Badge, TableWrap } from "../ui";

export function maskId(id: string | null) {
  if (!id) return "—";
  return id.length > 4 ? `••••${id.slice(-4)}` : id;
}

export function RegTable({ rows, showSession = true }: { rows: AdminRegRow[]; showSession?: boolean }) {
  return (
    <TableWrap>
      <table className="bk-table" data-testid="admin-registrations">
        <thead>
          <tr>
            <th>Mã</th>
            <th>Thí sinh</th>
            <th>MSSV</th>
            <th>CCCD</th>
            <th>Môn thi</th>
            {showSession && <th>Ca thi</th>}
            <th>Trạng thái</th>
            <th>Đăng ký lúc</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const st = REG_STATUS[r.status];
            return (
              <tr key={r.id}>
                <td className="font-mono font-semibold">
                  <Link href={`/admin/dang-ky/${r.id}`} className="text-bk-red hover:underline">{r.code}</Link>
                </td>
                <td>
                  <span className="font-medium">{r.full_name ?? "—"}</span>
                  <span className="block text-xs text-ink-2">{r.email}</span>
                </td>
                <td>{r.student_code}</td>
                <td className="tabular-nums">{maskId(r.id_number)}</td>
                <td>{r.subject_name}</td>
                {showSession && <td className="whitespace-nowrap text-xs">{fmtSessionTime(r.starts_at, r.ends_at)}<br />{r.venue_name}</td>}
                <td>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {r.attendance && <span className="mt-1 block text-xs text-ink-2">{r.attendance === "present" ? "Có mặt" : "Vắng"}</span>}
                </td>
                <td className="whitespace-nowrap text-xs">{fmtDateTime(r.created_at)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableWrap>
  );
}
