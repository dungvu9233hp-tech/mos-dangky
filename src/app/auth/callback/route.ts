import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { withUser } from "@/lib/db";
import { safeNext } from "@/lib/safe-next";
import { env } from "@/lib/env";

/** Supabase OAuth (Microsoft) quay về đây với ?code=… */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  // link đăng nhập qua email không mang ?next – lấy từ cookie lưu lúc gửi mã
  const jar = await cookies();
  const next = safeNext(url.searchParams.get("next") ?? jar.get("mos_next")?.value, "/");
  jar.delete("mos_next");
  const base = env().APP_URL;
  if (!code) return NextResponse.redirect(`${base}/dang-nhap?error=OAUTH`);

  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${base}/dang-nhap?error=OAUTH`);

  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub || !c.email) return NextResponse.redirect(`${base}/dang-nhap?error=OAUTH`);
  try {
    const [p] = await withUser(
      { sub: c.sub, email: String(c.email), user_metadata: (c.user_metadata as Record<string, unknown>) ?? {} },
      (tx) => tx`select full_name, consent_at from ensure_profile()`,
    );
    const target = p.consent_at ? next : `/ho-so?next=${encodeURIComponent(next)}`;
    return NextResponse.redirect(`${base}${target}`);
  } catch (e) {
    await supabase.auth.signOut();
    const code = (e as { message?: string }).message === "NOT_HUST" ? "NOT_HUST" : "OAUTH";
    return NextResponse.redirect(`${base}/dang-nhap?error=${code}`);
  }
}
