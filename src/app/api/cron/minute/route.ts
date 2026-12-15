import { connection } from "next/server";
import { db } from "@/lib/db";
import { processOutbox } from "@/lib/email/outbox";
import { cronAuthorized } from "@/lib/cron-auth";

/** Mỗi phút (pg_cron + pg_net, hoặc Vercel Cron gói Pro): trả slot quá hạn, gửi email trong hàng đợi. */
export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  const [{ expired }] = await db()`select expire_holds() as expired`;
  const mail = await processOutbox(50);
  return Response.json({ expired, ...mail });
}
