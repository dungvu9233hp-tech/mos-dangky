import { connection } from "next/server";
import { db } from "@/lib/db";
import { processOutbox } from "@/lib/email/outbox";
import { cronAuthorized } from "@/lib/cron-auth";

/** Hằng ngày 18:00 giờ VN (vercel.json): nhắc lịch thi ngày mai + dọn hàng đợi. */
export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  const [{ expired }] = await db()`select expire_holds() as expired`;
  const [{ reminders }] = await db()`select enqueue_exam_reminders() as reminders`;
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < 20; i++) {
    const r = await processOutbox(50);
    sent += r.sent;
    failed += r.failed;
    if (r.sent + r.failed < 50) break;
  }
  return Response.json({ expired, reminders, sent, failed });
}
