import "server-only";
import postgres from "postgres";
import { env } from "./env";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

const g = globalThis as unknown as { __mosSql?: Sql };

/** Kết nối Postgres (Supabase transaction pooler, cổng 6543). Quyền hệ thống – chỉ dùng phía server. */
export function db(): Sql {
  if (!g.__mosSql) {
    g.__mosSql = postgres(env().DATABASE_URL, {
      prepare: false, // bắt buộc với pooler chế độ transaction
      max: env().DB_POOL_MAX,
      idle_timeout: 20,
      connect_timeout: 10,
      onnotice: () => {},
      types: {
        // giữ cột `date` dạng chuỗi YYYY-MM-DD, tránh lệch múi giờ
        date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
      },
    });
  }
  return g.__mosSql;
}

export interface DbClaims {
  sub: string;
  email: string;
  role?: string;
  user_metadata?: Record<string, unknown>;
  [k: string]: unknown;
}

/**
 * Chạy truy vấn với quyền của người dùng: role `authenticated` + JWT claims,
 * giống hệt khi gọi qua Supabase API, nên RLS và kiểm tra quyền trong hàm SQL áp dụng đầy đủ.
 */
export async function withUser<T>(claims: DbClaims, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async (tx) => {
    const json = JSON.stringify({ ...claims, role: "authenticated" });
    await tx`select set_config('request.jwt.claims', ${json}, true)`;
    await tx.unsafe("set local role authenticated");
    return fn(tx);
  }) as Promise<T>;
}

/** Truy vấn với quyền khách (anon) – dữ liệu công khai. */
export async function withAnon<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async (tx) => {
    await tx.unsafe("set local role anon");
    return fn(tx);
  }) as Promise<T>;
}
