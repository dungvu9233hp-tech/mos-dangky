import "server-only";
import { env } from "./env";
import { safeEqual } from "./secure-compare";

/** Vercel Cron gửi "Authorization: Bearer <CRON_SECRET>". */
export function cronAuthorized(request: Request): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false;
  return safeEqual(request.headers.get("authorization")?.replace(/^Bearer\s+/i, ""), secret);
}
