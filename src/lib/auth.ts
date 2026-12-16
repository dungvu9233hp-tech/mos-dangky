import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { forbidden, redirect } from "next/navigation";
import { jwtVerify, SignJWT } from "jose";
import { env } from "./env";
import { withUser, type DbClaims } from "./db";
import { createSupabaseServer } from "./supabase/server";

export const DEV_COOKIE = "mos_dev_session";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  dob: string | null;
  gender: "male" | "female" | null;
  id_type: "cccd" | "passport";
  id_number: string | null;
  id_issued_date: string | null;
  id_issued_place: string | null;
  phone: string | null;
  student_code: string | null;
  school: string | null;
  class_name: string | null;
  role: "candidate" | "staff" | "admin" | "super_admin";
  consent_at: Date | null;
}

export interface Viewer {
  claims: DbClaims;
  profile: Profile;
}

const ROLE_RANK: Record<string, number> = { candidate: 0, staff: 1, admin: 2, super_admin: 3 };

export function hasRole(profile: Pick<Profile, "role">, min: "staff" | "admin" | "super_admin") {
  return ROLE_RANK[profile.role] >= ROLE_RANK[min];
}

export function profileComplete(p: Profile): boolean {
  return Boolean(p.full_name && p.dob && p.gender && p.id_number && p.phone && p.student_code && p.consent_at);
}

function devKey() {
  return new TextEncoder().encode(env().DEV_LOGIN_SECRET!);
}

export async function signDevSession(claims: DbClaims): Promise<string> {
  return new SignJWT({ email: claims.email, user_metadata: claims.user_metadata ?? {} })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(devKey());
}

/** JWT claims đã xác minh của người đang đăng nhập (hoặc null). */
export const getClaims = cache(async (): Promise<DbClaims | null> => {
  // kiểm tra hạn token dùng thời gian hiện tại: chỉ chạy lúc có request thật
  await io();
  if (env().AUTH_MODE === "dev") {
    const token = (await cookies()).get(DEV_COOKIE)?.value;
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, devKey());
      return {
        sub: String(payload.sub),
        email: String(payload.email),
        user_metadata: (payload.user_metadata as Record<string, unknown>) ?? {},
      };
    } catch {
      return null;
    }
  }
  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub || !c.email) return null;
  return { sub: c.sub, email: String(c.email), user_metadata: (c.user_metadata as Record<string, unknown>) ?? {} };
});

/** Người xem hiện tại kèm hồ sơ. Tạo hồ sơ ở lần đầu. null nếu chưa đăng nhập hoặc email không hợp lệ. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const claims = await getClaims();
  if (!claims) return null;
  try {
    const profile = await withUser(claims, async (tx) => {
      const [p] = await tx<Profile[]>`select * from profiles where id = ${claims.sub}`;
      if (p) return p;
      const [created] = await tx<Profile[]>`select * from ensure_profile()`;
      return created;
    });
    return { claims, profile };
  } catch (e) {
    if ((e as { message?: string }).message === "NOT_HUST") return null;
    throw e;
  }
});

export async function requireViewer(nextPath: string): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(`/dang-nhap?next=${encodeURIComponent(nextPath)}`);
  return v;
}

export async function requireRole(min: "staff" | "admin" | "super_admin", nextPath = "/admin"): Promise<Viewer> {
  const v = await requireViewer(nextPath);
  if (!hasRole(v.profile, min)) forbidden();
  return v;
}
