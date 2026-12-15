"use server";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { DEV_COOKIE, signDevSession } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { createSupabaseServer } from "@/lib/supabase/server";

export async function signInWithMicrosoft(formData: FormData) {
  const next = safeNext(String(formData.get("next") ?? ""), "/");
  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "azure",
    options: {
      scopes: "openid email profile",
      redirectTo: `${env().APP_URL}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data.url) redirect("/dang-nhap?error=OAUTH");
  redirect(data.url);
}

/** Đăng nhập giả lập – CHỈ khi AUTH_MODE=dev (phát triển/kiểm thử). */
export async function devLogin(formData: FormData) {
  if (env().AUTH_MODE !== "dev") redirect("/dang-nhap");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  const next = safeNext(String(formData.get("next") ?? ""), "/");
  const sql = db();
  const [{ ok }] = await sql`select email_domain_allowed(${email}) as ok`;
  if (!ok) redirect(`/dang-nhap?error=NOT_HUST&next=${encodeURIComponent(next)}`);
  const [u] = await sql`
    insert into auth.users (id, email, raw_user_meta_data) values (${randomUUID()}, ${email}, ${sql.json({ full_name: name })})
    on conflict (email) do update set email = excluded.email
    returning id`;
  const token = await signDevSession({ sub: u.id, email, user_metadata: { full_name: name } });
  (await cookies()).set(DEV_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 7 * 86400 });
  redirect(next);
}
