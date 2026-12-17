import "server-only";
import { connection } from "next/server";
import { withUser, type DbClaims } from "../db";
import { plain } from "../plain";

const UUID = /^[0-9a-f-]{36}$/i;

export interface AdminSessionRow {
  id: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  seats_taken: number;
  fee: number | null;
  reg_opens_at: string;
  reg_closes_at: string;
  status: string;
  version: number;
  waitlist_enabled: boolean;
  note: string | null;
  venue_id: string;
  venue_name: string;
  building: string | null;
  max_capacity: number;
  subjects: { id: string; name: string; level: string }[];
  confirmed: number;
  held: number;
  reviewing: number;
  waiting: number;
  finalized_at: string | null;
}

const SESSION_SELECT = `
  select s.id, s.starts_at, s.ends_at, s.capacity, s.seats_taken, s.fee, s.reg_opens_at, s.reg_closes_at, s.status,
         s.version, s.waitlist_enabled, s.note, s.finalized_at, s.venue_id, v.name as venue_name, v.building, v.max_capacity,
         (select coalesce(json_agg(json_build_object('id', sj.id, 'name', sj.name, 'level', sj.level) order by sj.sort_order, sj.name), '[]')
            from session_subjects ss join subjects sj on sj.id = ss.subject_id where ss.session_id = s.id) as subjects,
         (select count(*) from registrations r where r.session_id = s.id and r.status = 'confirmed')::int as confirmed,
         (select count(*) from registrations r where r.session_id = s.id and r.status = 'held')::int as held,
         (select count(*) from registrations r where r.session_id = s.id and r.status = 'pending_review')::int as reviewing,
         (select count(*) from waitlist w where w.session_id = s.id and w.status = 'waiting')::int as waiting
  from sessions s join venues v on v.id = s.venue_id`;

export async function adminSessions(claims: DbClaims, scope: "upcoming" | "past" | "all" = "upcoming"): Promise<AdminSessionRow[]> {
  await connection();
  const where =
    scope === "upcoming" ? "where s.ends_at > now() - interval '1 day'" : scope === "past" ? "where s.ends_at <= now()" : "";
  const order = scope === "past" ? "order by s.starts_at desc" : "order by s.starts_at";
  const rows = await withUser(claims, (tx) => tx.unsafe(`${SESSION_SELECT} ${where} ${order} limit 500`));
  return plain(rows) as unknown as AdminSessionRow[];
}

export async function adminSession(claims: DbClaims, id: string): Promise<AdminSessionRow | null> {
  if (!UUID.test(id)) return null;
  await connection();
  const rows = await withUser(claims, (tx) => tx.unsafe(`${SESSION_SELECT} where s.id = $1`, [id]));
  return rows[0] ? (plain(rows[0]) as unknown as AdminSessionRow) : null;
}

export interface AdminRegRow {
  id: string;
  code: string;
  status: string;
  source: string;
  fee: number;
  created_at: string;
  hold_expires_at: string | null;
  attendance: string | null;
  admin_note: string | null;
  cancel_reason: string | null;
  user_id: string;
  email: string;
  full_name: string | null;
  student_code: string | null;
  id_number: string | null;
  phone: string | null;
  dob: string | null;
  subject_name: string;
  session_id: string;
  starts_at: string;
  ends_at: string;
  venue_name: string;
  session_status: string;
  payment_id: string | null;
  payment_status: string | null;
  receipt_path: string | null;
}

const REG_SELECT = `
  select r.id, r.code, r.status, r.source, r.fee, r.created_at, r.hold_expires_at, r.attendance, r.admin_note,
         r.cancel_reason, r.user_id, p.email, p.full_name, p.student_code, p.id_number, p.phone, p.dob,
         sj.name as subject_name, r.session_id, s.starts_at, s.ends_at, v.name as venue_name, s.status as session_status,
         pay.id as payment_id, pay.status as payment_status, pay.receipt_path
  from registrations r
  join profiles p on p.id = r.user_id
  join subjects sj on sj.id = r.subject_id
  join sessions s on s.id = r.session_id
  join venues v on v.id = s.venue_id
  left join lateral (select id, status, receipt_path from payments where registration_id = r.id order by created_at desc limit 1) pay on true`;

export interface RegFilters {
  q?: string;
  session?: string;
  status?: string;
  page?: number;
}

export async function adminRegistrations(claims: DbClaims, f: RegFilters): Promise<{ rows: AdminRegRow[]; total: number }> {
  await connection();
  const pageSize = 50;
  const page = Math.max(1, f.page ?? 1);
  const conds: string[] = [];
  const args: unknown[] = [];
  if (f.q?.trim()) {
    args.push(`%${f.q.trim().toLowerCase()}%`);
    const i = args.length;
    conds.push(`(lower(p.full_name) like $${i} or lower(p.email) like $${i} or p.student_code like $${i}
                 or p.id_number like $${i} or lower(r.code) like $${i} or p.phone like $${i})`);
  }
  if (f.session && UUID.test(f.session)) {
    args.push(f.session);
    conds.push(`r.session_id = $${args.length}`);
  }
  const STATUSES = ["held", "pending_review", "confirmed", "expired", "cancelled", "rejected"];
  if (f.status === "active") conds.push(`r.status in ('held','pending_review','confirmed')`);
  else if (f.status && STATUSES.includes(f.status)) {
    args.push(f.status);
    conds.push(`r.status = $${args.length}`);
  }
  const where = conds.length ? `where ${conds.join(" and ")}` : "";
  const { rows, total } = await withUser(claims, async (tx) => {
    const rows = await tx.unsafe(
      `${REG_SELECT} ${where} order by r.created_at desc limit ${pageSize} offset ${(page - 1) * pageSize}`,
      args as never[],
    );
    const [{ n }] = await tx.unsafe(
      `select count(*)::int as n from registrations r join profiles p on p.id = r.user_id ${where}`,
      args as never[],
    );
    return { rows, total: n as number };
  });
  return { rows: plain(rows) as unknown as AdminRegRow[], total };
}

export async function adminRegistration(claims: DbClaims, id: string) {
  if (!UUID.test(id)) return null;
  await connection();
  return withUser(claims, async (tx) => {
    const [reg] = await tx.unsafe(`${REG_SELECT} where r.id = $1`, [id]);
    if (!reg) return null;
    const [profile] = await tx`select * from profiles where id = ${reg.user_id}`;
    const payments = await tx`select * from payments where registration_id = ${id} order by created_at desc`;
    const logs = await tx`select a.*, p.email as actor_email from audit_logs a left join profiles p on p.id = a.actor_id
                          where a.entity = 'registration' and a.entity_id = ${id} order by a.created_at desc`;
    const others = await tx`select r.id, r.code, r.status, sj.name as subject_name, s.starts_at
                            from registrations r join subjects sj on sj.id = r.subject_id join sessions s on s.id = r.session_id
                            where r.user_id = ${reg.user_id} and r.id <> ${id} order by r.created_at desc`;
    return plain({ reg, profile, payments, logs, others }) as unknown as {
      reg: AdminRegRow;
      profile: Record<string, string | null>;
      payments: Record<string, string | number | null>[];
      logs: { id: number; action: string; actor_email: string | null; created_at: string; before: unknown; after: unknown }[];
      others: { id: string; code: string; status: string; subject_name: string; starts_at: string }[];
    };
  });
}

export async function pendingPayments(claims: DbClaims): Promise<AdminRegRow[]> {
  await connection();
  const rows = await withUser(claims, (tx) =>
    tx.unsafe(`${REG_SELECT} where r.status = 'pending_review' order by pay.status nulls last, r.updated_at`),
  );
  return plain(rows) as unknown as AdminRegRow[];
}

export async function unmatchedPayments(claims: DbClaims) {
  await connection();
  const rows = await withUser(
    claims,
    (tx) => tx`select p.id, p.amount, p.transfer_content, p.provider_tx_id, p.created_at, r.code, r.status as reg_status, r.id as registration_id
               from payments p left join registrations r on r.id = p.registration_id
               where p.status = 'unmatched' order by p.created_at desc limit 200`,
  );
  return plain(rows) as unknown as {
    id: string; amount: number; transfer_content: string | null; provider_tx_id: string | null; created_at: string;
    code: string | null; reg_status: string | null; registration_id: string | null;
  }[];
}

export async function dashboardStats(claims: DbClaims) {
  await connection();
  return withUser(claims, async (tx) => {
    const [c] = await tx`
      select
        count(*) filter (where r.status = 'confirmed')::int as confirmed,
        count(*) filter (where r.status = 'pending_review')::int as reviewing,
        count(*) filter (where r.status = 'held')::int as held,
        count(*) filter (where r.created_at > now() - interval '24 hours')::int as last24h
      from registrations r join sessions s on s.id = r.session_id
      where s.ends_at > now() - interval '1 day'`;
    const [money] = await tx`
      select coalesce(sum(p.amount), 0)::bigint as paid, coalesce(sum(p.refunded_amount), 0)::bigint as refunded
      from payments p where p.status in ('paid', 'refunded')`;
    const [{ n: unmatched }] = await tx`select count(*)::int as n from payments where status = 'unmatched'`;
    const [{ n: waiting }] = await tx`select count(*)::int as n from waitlist where status = 'waiting'`;
    return {
      confirmed: c.confirmed as number,
      reviewing: c.reviewing as number,
      held: c.held as number,
      last24h: c.last24h as number,
      paid: Number(money.paid),
      refunded: Number(money.refunded),
      unmatched: unmatched as number,
      waiting: waiting as number,
    };
  });
}

export async function waitlistOverview(claims: DbClaims) {
  await connection();
  const rows = await withUser(
    claims,
    (tx) => tx`
      select w.id, w.status, w.created_at, w.invited_at, p.full_name, p.email, p.student_code, sj.name as subject_name,
             s.id as session_id, s.starts_at, s.ends_at, s.capacity, s.seats_taken, v.name as venue_name,
             row_number() over (partition by w.session_id, (w.status = 'waiting') order by w.created_at)::int as position
      from waitlist w
      join profiles p on p.id = w.user_id
      join subjects sj on sj.id = w.subject_id
      join sessions s on s.id = w.session_id
      join venues v on v.id = s.venue_id
      where s.ends_at > now() and w.status in ('waiting', 'invited')
      order by s.starts_at, w.status desc, w.created_at`,
  );
  return plain(rows) as unknown as {
    id: string; status: string; created_at: string; invited_at: string | null; full_name: string | null; email: string;
    student_code: string | null; subject_name: string; session_id: string; starts_at: string; ends_at: string;
    capacity: number; seats_taken: number; venue_name: string; position: number;
  }[];
}

export async function auditLogs(claims: DbClaims, f: { action?: string; page?: number }) {
  await connection();
  const page = Math.max(1, f.page ?? 1);
  const rows = await withUser(
    claims,
    (tx) => tx`
      select a.id, a.action, a.entity, a.entity_id, a.before, a.after, a.created_at, p.email as actor_email, p.full_name as actor_name
      from audit_logs a left join profiles p on p.id = a.actor_id
      ${f.action ? tx`where a.action like ${f.action + "%"}` : tx``}
      order by a.created_at desc limit 100 offset ${(page - 1) * 100}`,
  );
  return plain(rows) as unknown as {
    id: number; action: string; entity: string; entity_id: string | null; before: unknown; after: unknown;
    created_at: string; actor_email: string | null; actor_name: string | null;
  }[];
}

export async function staffAccounts(claims: DbClaims) {
  await connection();
  const rows = await withUser(
    claims,
    (tx) => tx`select id, email, full_name, role, created_at from profiles where role <> 'candidate'
               order by case role when 'super_admin' then 0 when 'admin' then 1 else 2 end, email`,
  );
  return plain(rows) as unknown as { id: string; email: string; full_name: string | null; role: string; created_at: string }[];
}

export async function catalog(claims: DbClaims) {
  await connection();
  return withUser(claims, async (tx) => {
    const subjects = await tx`select s.*, (select count(*) from session_subjects x where x.subject_id = s.id)::int as used
                              from subjects s order by s.sort_order, s.name`;
    const venues = await tx`select v.*, (select count(*) from sessions x where x.venue_id = v.id)::int as used
                            from venues v order by v.active desc, v.name`;
    return plain({ subjects, venues }) as unknown as {
      subjects: { id: string; code: string; name: string; app: string; version: string; level: string; default_fee: number;
        requires_subject_id: string | null; active: boolean; sort_order: number; used: number }[];
      venues: { id: string; name: string; building: string | null; max_capacity: number; note: string | null; active: boolean; used: number }[];
    };
  });
}

export async function checkInList(claims: DbClaims, sessionId: string) {
  if (!UUID.test(sessionId)) return [];
  await connection();
  const rows = await withUser(claims, (tx) =>
    tx.unsafe(`${REG_SELECT} where r.session_id = $1 and r.status = 'confirmed' order by p.full_name`, [sessionId]),
  );
  return plain(rows) as unknown as AdminRegRow[];
}

export async function exportRows(claims: DbClaims, sessionIds: string[]) {
  const ids = sessionIds.filter((x) => UUID.test(x));
  if (!ids.length) return [];
  return withUser(
    claims,
    (tx) => tx`
      select r.code, r.status, r.fee, r.attendance, p.full_name, p.dob, p.gender, p.id_type, p.id_number, p.id_issued_date,
             p.id_issued_place, p.phone, p.email, p.student_code, p.school, p.class_name,
             sj.code as subject_code, sj.name as subject_name, sj.app, sj.version, sj.level,
             s.starts_at, s.ends_at, v.name as venue_name, v.building
      from registrations r
      join profiles p on p.id = r.user_id
      join subjects sj on sj.id = r.subject_id
      join sessions s on s.id = r.session_id
      join venues v on v.id = s.venue_id
      where r.session_id = any(${ids}::uuid[]) and r.status = 'confirmed'
      order by s.starts_at, v.name, sj.sort_order, p.full_name`,
  );
}

export interface CandidateAccount {
  id: string;
  email: string;
  full_name: string | null;
  student_code: string | null;
  role: string;
  created_at: string;
  created_ip: string | null;
  created_user_agent: string | null;
  last_login_at: string | null;
  last_login_ip: string | null;
  active_regs: number;
  total_regs: number;
}

export async function findAccounts(claims: DbClaims, q: string): Promise<CandidateAccount[]> {
  const term = q.trim().toLowerCase();
  if (term.length < 3) return [];
  await connection();
  const rows = await withUser(
    claims,
    (tx) => tx`
      select p.id, p.email, p.full_name, p.student_code, p.role, p.created_at, p.created_ip, p.created_user_agent,
             p.last_login_at, p.last_login_ip,
             (select count(*) from registrations r where r.user_id = p.id and r.status in ('held','pending_review','confirmed'))::int as active_regs,
             (select count(*) from registrations r where r.user_id = p.id)::int as total_regs
      from profiles p
      where lower(p.email) like ${"%" + term + "%"} or p.student_code = ${term} or p.id_number = ${term.toUpperCase()}
      order by p.created_at desc limit 20`,
  );
  return plain(rows) as unknown as CandidateAccount[];
}

/** Nhiều tài khoản thí sinh tạo từ cùng một địa chỉ IP – dấu hiệu tạo hàng loạt / dùng email người khác. */
export async function suspiciousAccounts(claims: DbClaims, minCount = 3) {
  await connection();
  const rows = await withUser(
    claims,
    (tx) => tx`
      select created_ip as ip, count(*)::int as n, min(created_at) as first_at, max(created_at) as last_at,
             json_agg(json_build_object('id', id, 'email', email, 'full_name', full_name) order by created_at) as accounts
      from profiles
      where role = 'candidate' and created_ip is not null and created_ip <> ''
      group by created_ip having count(*) >= ${minCount}
      order by count(*) desc, max(created_at) desc limit 50`,
  );
  return plain(rows) as unknown as { ip: string; n: number; first_at: string; last_at: string; accounts: { id: string; email: string; full_name: string | null }[] }[];
}
