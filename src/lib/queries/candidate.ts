import "server-only";
import { connection } from "next/server";
import { withUser, type DbClaims } from "../db";
import { plain } from "../plain";

export interface MyRegistration {
  id: string;
  code: string;
  status: string;
  source: string;
  hold_expires_at: string | null;
  fee: number;
  created_at: string;
  confirmed_at: string | null;
  cancel_reason: string | null;
  attendance: string | null;
  subject_id: string;
  subject_name: string;
  subject_level: string;
  session_id: string;
  starts_at: string;
  ends_at: string;
  session_status: string;
  venue_name: string;
  building: string | null;
  payment_status: string | null;
  receipt_path: string | null;
}

const BASE = `
  select r.id, r.code, r.status, r.source, r.hold_expires_at, r.fee, r.created_at, r.confirmed_at, r.cancel_reason,
         r.attendance, r.subject_id, sj.name as subject_name, sj.level as subject_level, r.session_id,
         s.starts_at, s.ends_at, s.status as session_status, v.name as venue_name, v.building,
         p.status as payment_status, p.receipt_path
  from registrations r
  join sessions s on s.id = r.session_id
  join venues v on v.id = s.venue_id
  join subjects sj on sj.id = r.subject_id
  left join lateral (
    select status, receipt_path from payments where registration_id = r.id order by created_at desc limit 1
  ) p on true`;

export async function myRegistrations(claims: DbClaims): Promise<MyRegistration[]> {
  await connection();
  const rows = await withUser(claims, (tx) =>
    tx.unsafe(`${BASE} where r.user_id = $1 order by (r.status in ('held','pending_review','confirmed')) desc, s.starts_at desc`, [claims.sub]),
  );
  return plain(rows) as unknown as MyRegistration[];
}

export async function myRegistration(claims: DbClaims, id: string): Promise<MyRegistration | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await connection();
  const rows = await withUser(claims, (tx) => tx.unsafe(`${BASE} where r.id = $1 and r.user_id = $2`, [id, claims.sub]));
  return rows[0] ? (plain(rows[0]) as unknown as MyRegistration) : null;
}

export interface MyWaitlistEntry {
  id: string;
  status: string;
  created_at: string;
  position: number;
  subject_name: string;
  session_id: string;
  starts_at: string;
  ends_at: string;
  venue_name: string;
}

export async function myWaitlist(claims: DbClaims): Promise<MyWaitlistEntry[]> {
  await connection();
  const rows = await withUser(
    claims,
    (tx) => tx`
      select w.id, w.status, w.created_at, sj.name as subject_name, w.session_id, s.starts_at, s.ends_at, v.name as venue_name,
             (select count(*) from waitlist w2 where w2.session_id = w.session_id and w2.status = 'waiting'
                and w2.created_at <= w.created_at)::int as position
      from waitlist w
      join sessions s on s.id = w.session_id
      join venues v on v.id = s.venue_id
      join subjects sj on sj.id = w.subject_id
      where w.user_id = ${claims.sub} and w.status = 'waiting' and s.ends_at > now()
      order by s.starts_at`,
  );
  return plain(rows) as unknown as MyWaitlistEntry[];
}

/** Hồ sơ bị khóa họ tên/giấy tờ khi có đăng ký chờ duyệt hoặc đã xác nhận. */
export async function profileLocked(claims: DbClaims): Promise<boolean> {
  const rows = await withUser(
    claims,
    (tx) => tx`select exists (select 1 from registrations where user_id = ${claims.sub}
                              and status in ('pending_review', 'confirmed')) as locked`,
  );
  return Boolean(rows[0]?.locked);
}

/** Môn thi thí sinh đang có đăng ký hiệu lực (để không cho đăng ký trùng). */
export async function myActiveSubjects(claims: DbClaims): Promise<Record<string, string>> {
  const rows = await withUser(
    claims,
    (tx) => tx`select subject_id, id from registrations
               where user_id = ${claims.sub} and status in ('held', 'pending_review', 'confirmed')`,
  );
  return Object.fromEntries(rows.map((r) => [r.subject_id, r.id]));
}
