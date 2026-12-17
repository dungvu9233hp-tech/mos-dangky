"use server";
import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { db, withUser } from "@/lib/db";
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

// ---------------------------------------------------------------- đăng nhập bằng mã email

export interface CodeLoginState {
  step: "email" | "code";
  email?: string;
  error?: string;
  info?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function authErrorMessage(err: { code?: string; status?: number; message?: string }): string {
  if (err.code === "over_email_send_rate_limit" || err.code === "over_request_rate_limit" || err.status === 429) {
    return "Hệ thống đang gửi quá nhiều email. Vui lòng thử lại sau ít phút.";
  }
  if (err.code === "email_address_not_authorized") {
    return "Máy chủ chưa được cấu hình để gửi email cho địa chỉ này (CLB cần bật SMTP riêng trên Supabase).";
  }
  if (err.code === "otp_expired" || err.code === "invalid_credentials") {
    return "Mã không đúng hoặc đã hết hạn. Kiểm tra lại hoặc bấm Gửi lại mã.";
  }
  if (err.code === "email_provider_disabled" || err.code === "otp_disabled" || err.code === "signup_disabled") {
    return "Đăng nhập bằng email đang tắt trên Supabase (Authentication → Sign In / Providers → Email).";
  }
  console.error("[auth]", err);
  return "Không gửi/xác minh được mã. Vui lòng thử lại.";
}

/** Bước 1: kiểm tra email trường rồi nhờ Supabase gửi mã (kèm link) về hộp thư. */
export async function sendLoginCode(_prev: CodeLoginState, formData: FormData): Promise<CodeLoginState> {
  if (!env().LOGIN_METHODS.includes("email") || env().AUTH_MODE !== "supabase") return { step: "email", error: "Đăng nhập bằng email đang tắt." };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const next = safeNext(String(formData.get("next") ?? ""), "/");
  if (!EMAIL_RE.test(email)) return { step: "email", email, error: "Email không hợp lệ." };
  const [{ ok }] = await db()`select email_domain_allowed(${email}) as ok`;
  if (!ok) {
    return {
      step: "email",
      email,
      error: "Hệ thống chỉ dành cho sinh viên Đại học Bách khoa Hà Nội. Vui lòng dùng email trường (@sis.hust.edu.vn).",
    };
  }
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: `${env().APP_URL}/auth/callback` },
  });
  if (error) return { step: "email", email, error: authErrorMessage(error) };
  (await cookies()).set("mos_next", next, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 3600 });
  return { step: "code", email, info: `Đã gửi mã đăng nhập tới ${email}. Kiểm tra cả mục Spam/Thư rác.` };
}

/** Bước 2: xác minh mã 6 số; thành công thì tạo hồ sơ và chuyển trang. */
export async function verifyLoginCode(_prev: CodeLoginState, formData: FormData): Promise<CodeLoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const token = String(formData.get("token") ?? "").replace(/\s/g, "");
  if (!/^\d{6,10}$/.test(token)) return { step: "code", email, error: "Nhập mã gồm các chữ số trong email." };
  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error || !data.user) return { step: "code", email, error: authErrorMessage(error ?? {}) };

  const jar = await cookies();
  const next = safeNext(jar.get("mos_next")?.value, "/");
  jar.delete("mos_next");
  let consent: unknown = null;
  try {
    const [p] = await withUser(
      { sub: data.user.id, email, user_metadata: data.user.user_metadata ?? {} },
      (tx) => tx`select consent_at from ensure_profile()`,
    );
    consent = p.consent_at;
  } catch (e) {
    await supabase.auth.signOut();
    const code = (e as { message?: string }).message;
    return { step: "email", email, error: code === "NOT_HUST" ? "Email không thuộc tên miền được phép." : "Không tạo được hồ sơ, vui lòng thử lại." };
  }
  redirect(consent ? next : `/ho-so?next=${encodeURIComponent(next)}`);
}

// ---------------------------------------------------------------- đăng nhập bằng mật khẩu
// Tạo tài khoản / đăng nhập gọi Supabase trực tiếp từ trình duyệt (để Supabase giới hạn theo IP từng sinh viên);
// máy chủ chỉ kiểm tra tên miền trước và hoàn tất hồ sơ sau.

export async function checkSignupEmail(email: string): Promise<{ ok: boolean; error?: string }> {
  const e = email.trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return { ok: false, error: "Email không hợp lệ." };
  const [{ ok }] = await db()`select email_domain_allowed(${e}) as ok`;
  return ok
    ? { ok: true }
    : { ok: false, error: "Hệ thống chỉ dành cho sinh viên Đại học Bách khoa Hà Nội. Vui lòng dùng email trường (@sis.hust.edu.vn)." };
}

/** Gọi sau khi trình duyệt đã đăng nhập Supabase: tạo/kiểm tra hồ sơ, ghi IP, trả về trang cần chuyển tới. */
export async function finishPasswordLogin(nextPath: string): Promise<{ ok: boolean; target?: string; error?: string }> {
  const next = safeNext(nextPath, "/");
  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub || !c.email) return { ok: false, error: "Phiên đăng nhập không hợp lệ, vui lòng thử lại." };
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim();
  const ua = h.get("user-agent") ?? "";
  try {
    const claims = { sub: c.sub, email: String(c.email), user_metadata: (c.user_metadata as Record<string, unknown>) ?? {} };
    const consent = await withUser(claims, async (tx) => {
      const [p] = await tx`select consent_at from ensure_profile()`;
      await tx`select record_login(${ip}, ${ua})`;
      return p.consent_at;
    });
    return { ok: true, target: consent ? next : `/ho-so?next=${encodeURIComponent(next)}` };
  } catch (e) {
    await supabase.auth.signOut();
    const code = (e as { message?: string }).message;
    return { ok: false, error: code === "NOT_HUST" ? "Email không thuộc tên miền được phép." : "Không tạo được hồ sơ, vui lòng thử lại." };
  }
}
