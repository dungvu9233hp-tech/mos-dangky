import { connection } from "next/server";
import postgres from "postgres";
import { safeEqual } from "@/lib/secure-compare";

/**
 * Tự kiểm tra cấu hình khi triển khai: /api/health?key=<CRON_SECRET>
 * Chỉ trả tên biến/thông báo lỗi, không bao giờ trả giá trị bí mật.
 */
export async function GET(request: Request) {
  await connection();
  const key = new URL(request.url).searchParams.get("key");
  if (!safeEqual(key, process.env.CRON_SECRET)) {
    return Response.json({ error: "Thêm ?key=<CRON_SECRET> vào cuối địa chỉ" }, { status: 401 });
  }
  const out: Record<string, unknown> = {};

  // 1. Biến môi trường
  try {
    const { env } = await import("@/lib/env");
    const e = env();
    out.env = { ok: true, AUTH_MODE: e.AUTH_MODE, STORAGE_DRIVER: e.STORAGE_DRIVER, EMAIL_DRIVER: e.EMAIL_DRIVER, APP_URL: e.APP_URL };
  } catch (err) {
    out.env = { ok: false, error: (err as Error).message };
  }

  // 2. Kết nối cơ sở dữ liệu
  const url = process.env.DATABASE_URL;
  if (!url) {
    out.database = { ok: false, error: "Thiếu DATABASE_URL" };
  } else {
    let parsedHost = "";
    try {
      const u = new URL(url);
      parsedHost = `${u.hostname}:${u.port || "5432"}`;
      out.database_target = { host: parsedHost, user: decodeURIComponent(u.username), database: u.pathname.slice(1) };
      if (u.port && u.port !== "6543") out.database_hint = "Nên dùng Transaction pooler cổng 6543.";
    } catch {
      out.database = { ok: false, error: "DATABASE_URL không đúng định dạng. Nếu mật khẩu có ký tự đặc biệt (@ # / ? : %), hãy đổi mật khẩu chỉ gồm chữ và số." };
    }
    if (!out.database) {
      const sql = postgres(url, { prepare: false, max: 1, connect_timeout: 10, idle_timeout: 1, onnotice: () => {} });
      try {
        await sql`select 1`;
        out.database = { ok: true };
        const [m] = await sql`select to_regclass('public.settings') is not null as settings,
                                     to_regprocedure('public.reserve_slot(uuid,uuid)') is not null as functions,
                                     exists (select 1 from pg_policies where tablename = 'sessions') as policies`;
        out.migrations = {
          ok: m.settings && m.functions && m.policies,
          schema: m.settings, functions: m.functions, security: m.policies,
          hint: m.settings && m.functions && m.policies ? undefined : "Chạy lại đủ 3 file trong supabase/migrations theo thứ tự.",
        };
        try {
          await sql.begin(async (tx) => {
            await tx.unsafe("set local role anon");
            await tx`select count(*) from sessions`;
          });
          out.rls_role_switch = { ok: true };
        } catch (err) {
          out.rls_role_switch = { ok: false, error: (err as Error).message };
        }
        const [{ n }] = await sql`select count(*)::int as n from settings where key = 'bootstrap_super_admins' and value <> '[]'::jsonb`.catch(() => [{ n: 0 }]);
        out.super_admin_configured = n > 0;
      } catch (err) {
        const e = err as { message?: string; code?: string };
        out.database = { ok: false, code: e.code, error: e.message };
      } finally {
        await sql.end({ timeout: 1 }).catch(() => {});
      }
    }
  }
  const ok = (out.env as { ok: boolean })?.ok && (out.database as { ok: boolean })?.ok && (out.migrations as { ok: boolean })?.ok;
  return Response.json({ ok, ...out }, { status: ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
}
