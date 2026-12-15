import "server-only";
import { db } from "../db";
import { env } from "../env";
import { sendEmail } from "./send";
import { renderEmail, type EmailPayload } from "./templates";

/** Gửi một lô email trong hàng đợi (transactional outbox). Trả về số email đã gửi. */
export async function processOutbox(limit = 20): Promise<{ sent: number; failed: number }> {
  const sql = db();
  const [club] = await sql`select value from settings where key = 'club'`;
  const ctx = { appUrl: env().APP_URL, clubName: (club?.value?.name as string) || "CLB" };
  const batch = await sql<{ id: number; to_email: string; template: string; payload: EmailPayload }[]>`
    select id, to_email, template, payload from claim_emails(${limit})`;
  let sent = 0;
  let failed = 0;
  await Promise.all(
    batch.map(async (m) => {
      try {
        await sendEmail(m.to_email, renderEmail(m.template, m.payload, ctx));
        await sql`select finish_email(${m.id}, true, null)`;
        sent++;
      } catch (err) {
        failed++;
        await sql`select finish_email(${m.id}, false, ${String((err as Error).message).slice(0, 500)})`;
      }
    }),
  );
  return { sent, failed };
}
