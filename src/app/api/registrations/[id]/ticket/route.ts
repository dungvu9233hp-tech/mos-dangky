import { connection } from "next/server";
import { getViewer } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { env } from "@/lib/env";
import { signTicket } from "@/lib/qr-token";
import { getSettings } from "@/lib/queries/settings";
import { renderTicketPdf } from "@/lib/ticket-pdf";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const v = await getViewer();
  if (!v) return new Response("Unauthorized", { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  // RLS: chủ đăng ký hoặc staff mới đọc được
  const rows = await withUser(
    v.claims,
    (tx) => tx`
      select r.id, r.code, r.status, r.fee, p.full_name, p.dob, p.gender, p.id_type, p.id_number, p.student_code,
             sj.name as subject_name, sj.level, s.starts_at, s.ends_at, vn.name as venue_name, vn.building
      from registrations r
      join profiles p on p.id = r.user_id
      join subjects sj on sj.id = r.subject_id
      join sessions s on s.id = r.session_id
      join venues vn on vn.id = s.venue_id
      where r.id = ${id}`,
  );
  const r = rows[0];
  if (!r) return new Response("Not found", { status: 404 });
  if (r.status !== "confirmed") return new Response("Đăng ký chưa được xác nhận", { status: 409 });

  const settings = await getSettings();
  const pdf = await renderTicketPdf({
    clubName: settings.club.name,
    code: r.code,
    token: signTicket(r.id, env().QR_HMAC_SECRET),
    fullName: r.full_name,
    dob: r.dob,
    gender: r.gender,
    idType: r.id_type,
    idNumber: r.id_number,
    studentCode: r.student_code,
    subject: `${r.subject_name}${r.level === "expert" ? " (Expert)" : ""}`,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    venue: `${r.venue_name}${r.building ? ` – ${r.building}` : ""}`,
    fee: r.fee,
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="phieu-du-thi-${r.code}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
