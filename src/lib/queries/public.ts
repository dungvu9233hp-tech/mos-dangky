import "server-only";
import { connection } from "next/server";
import { withAnon } from "../db";
import { plain } from "../plain";

export interface SessionSubject {
  id: string;
  name: string;
  code: string;
  app: string;
  version: string;
  level: string;
  fee: number;
  requires_subject_id: string | null;
}

export interface PublicSession {
  id: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  seats_taken: number;
  fee: number | null;
  reg_opens_at: string;
  reg_closes_at: string;
  status: string;
  waitlist_enabled: boolean;
  note: string | null;
  venue_name: string;
  building: string | null;
  subjects: SessionSubject[];
}

export interface SessionFilters {
  app?: string;
  version?: string;
  level?: string;
  from?: string;
  to?: string;
  available?: boolean;
  limit?: number;
}

const APPS = ["word", "excel", "powerpoint", "outlook", "access"];
const VERSIONS = ["2016", "2019", "365"];
const LEVELS = ["specialist", "expert"];
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function listPublicSessions(f: SessionFilters = {}): Promise<PublicSession[]> {
  await connection();
  const rows = await withAnon(async (tx) => {
    const subjectFilter = (col: string, val: string | undefined, allowed: string[]) =>
      val && allowed.includes(val)
        ? tx`and exists (select 1 from session_subjects x join subjects y on y.id = x.subject_id
                         where x.session_id = s.id and ${tx(col)} = ${val})`
        : tx``;
    return tx`
      select s.id, s.starts_at, s.ends_at, s.capacity, s.seats_taken, s.fee, s.reg_opens_at, s.reg_closes_at,
             s.status, s.waitlist_enabled, s.note, v.name as venue_name, v.building,
             coalesce(json_agg(json_build_object(
               'id', sj.id, 'name', sj.name, 'code', sj.code, 'app', sj.app, 'version', sj.version,
               'level', sj.level, 'fee', coalesce(s.fee, sj.default_fee), 'requires_subject_id', sj.requires_subject_id
             ) order by sj.sort_order, sj.name), '[]') as subjects
      from sessions s
      join venues v on v.id = s.venue_id
      join session_subjects ss on ss.session_id = s.id
      join subjects sj on sj.id = ss.subject_id
      where s.status in ('open', 'paused', 'closed', 'finalized')
        and s.ends_at > now()
        ${subjectFilter("y.app", f.app, APPS)}
        ${subjectFilter("y.version", f.version, VERSIONS)}
        ${subjectFilter("y.level", f.level, LEVELS)}
        ${isDate(f.from) ? tx`and s.starts_at >= (${f.from!}::date)::timestamp at time zone 'Asia/Ho_Chi_Minh'` : tx``}
        ${isDate(f.to) ? tx`and s.starts_at < ((${f.to!}::date + 1))::timestamp at time zone 'Asia/Ho_Chi_Minh'` : tx``}
        ${f.available ? tx`and s.status = 'open' and s.seats_taken < s.capacity and now() < s.reg_closes_at` : tx``}
      group by s.id, v.id
      order by s.starts_at, v.name
      ${f.limit ? tx`limit ${f.limit}` : tx``}`;
  });
  return plain(rows) as unknown as PublicSession[];
}

export async function getPublicSession(id: string): Promise<PublicSession | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await connection();
  const rows = await withAnon(
    (tx) => tx`
      select s.id, s.starts_at, s.ends_at, s.capacity, s.seats_taken, s.fee, s.reg_opens_at, s.reg_closes_at,
             s.status, s.waitlist_enabled, s.note, v.name as venue_name, v.building,
             coalesce(json_agg(json_build_object(
               'id', sj.id, 'name', sj.name, 'code', sj.code, 'app', sj.app, 'version', sj.version,
               'level', sj.level, 'fee', coalesce(s.fee, sj.default_fee), 'requires_subject_id', sj.requires_subject_id
             ) order by sj.sort_order, sj.name), '[]') as subjects
      from sessions s
      join venues v on v.id = s.venue_id
      join session_subjects ss on ss.session_id = s.id
      join subjects sj on sj.id = ss.subject_id
      where s.id = ${id}
      group by s.id, v.id`,
  );
  return rows[0] ? (plain(rows[0]) as unknown as PublicSession) : null;
}

export interface Availability {
  id: string;
  capacity: number;
  seats_taken: number;
  status: string;
}

export async function listAvailability(ids: string[]): Promise<Availability[]> {
  const valid = ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  if (!valid.length) return [];
  const rows = await withAnon(
    (tx) => tx`select id, capacity, seats_taken, status from sessions where id = any(${valid}::uuid[])`,
  );
  return plain(rows) as unknown as Availability[];
}
