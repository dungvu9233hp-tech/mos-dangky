import postgres from "postgres";
import { randomUUID } from "node:crypto";

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/mos_test";

export const sql = postgres(TEST_DB_URL, {
  max: 60,
  onnotice: () => {},
  prepare: false,
});

export type Tx = postgres.TransactionSql;

/** Chạy fn với vai trò "authenticated" và JWT claims giống Supabase. */
export async function asUser<T>(
  user: { id: string; email: string },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    const claims = JSON.stringify({ sub: user.id, email: user.email, role: "authenticated" });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx.unsafe("set local role authenticated");
    return fn(tx);
  }) as Promise<T>;
}

export async function asAnon<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx.unsafe("set local role anon");
    return fn(tx);
  }) as Promise<T>;
}

/** Bắt mã lỗi nghiệp vụ (message của exception P0001) hoặc lỗi Postgres. */
export async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const err = e as { message?: string; code?: string };
    return err.code === "P0001" ? (err.message ?? "") : `${err.code}:${err.message}`;
  }
  return "NO_ERROR";
}

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface TestUser {
  id: string;
  email: string;
}

export async function createUser(
  opts: { role?: string; complete?: boolean; email?: string } = {},
): Promise<TestUser> {
  const id = randomUUID();
  const email = opts.email ?? `sv.${uniq()}@sis.hust.edu.vn`;
  await sql`insert into auth.users (id, email) values (${id}, ${email})`;
  const user = { id, email };
  if (email.endsWith("hust.edu.vn")) {
    await asUser(user, (tx) => tx`select ensure_profile()`);
  } else {
    await sql`insert into profiles (id, email) values (${id}, ${email})`;
  }
  if (opts.complete !== false) {
    const n = seq++;
    await sql`
      update profiles set full_name = ${"Nguyễn Văn " + n}, dob = '2004-05-06', gender = 'male',
        id_type = 'cccd', id_number = ${String(100000000000 + Math.floor(Math.random() * 899999999999))},
        phone = ${"09" + String(10000000 + (n % 89999999)).padStart(8, "0")},
        student_code = ${"2022" + String(n).padStart(4, "0")}, consent_at = now()
      where id = ${id}`;
  }
  if (opts.role) await sql`update profiles set role = ${opts.role} where id = ${id}`;
  return user;
}

export async function createVenue(maxCapacity = 60): Promise<string> {
  const [v] = await sql`insert into venues (name, building, max_capacity)
    values (${"Phòng " + uniq()}, 'D9', ${maxCapacity}) returning id`;
  return v.id;
}

export async function createSubject(fee = 800000): Promise<string> {
  const [s] = await sql`insert into subjects (code, name, app, version, level, default_fee)
    values (${"T-" + uniq()}, 'Excel 365', 'excel', '365', 'specialist', ${fee}) returning id`;
  return s.id;
}

export async function createSession(opts: {
  capacity: number;
  subjects: string[];
  venueId?: string;
  status?: string;
  startsInHours?: number;
  durationMin?: number;
  fee?: number | null;
  waitlist?: boolean;
}): Promise<string> {
  const venueId = opts.venueId ?? (await createVenue(Math.max(opts.capacity, 60)));
  const starts = opts.startsInHours ?? 24 * 7 + Math.floor(Math.random() * 1000);
  const [s] = await sql`
    insert into sessions (venue_id, starts_at, ends_at, capacity, fee, reg_opens_at, reg_closes_at,
                          status, waitlist_enabled)
    values (${venueId}, now() + make_interval(hours => ${starts}),
            now() + make_interval(hours => ${starts}) + make_interval(mins => ${opts.durationMin ?? 50}),
            ${opts.capacity}, ${opts.fee ?? null}, now() - interval '1 hour',
            now() + make_interval(hours => ${starts}) - interval '1 hour',
            ${opts.status ?? "open"}, ${opts.waitlist ?? true})
    returning id`;
  for (const subj of opts.subjects) {
    await sql`insert into session_subjects (session_id, subject_id) values (${s.id}, ${subj})`;
  }
  return s.id;
}

export async function session(id: string) {
  const [s] = await sql`select * from sessions where id = ${id}`;
  return s;
}

export async function reserve(user: TestUser, sessionId: string, subjectId: string) {
  return asUser(user, async (tx) => {
    const [r] = await tx`select * from reserve_slot(${sessionId}, ${subjectId})`;
    return r;
  });
}
