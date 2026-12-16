import "server-only";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { env } from "../env";
import type { RenderedEmail } from "./templates";

export async function sendEmail(to: string, mail: RenderedEmail): Promise<void> {
  const e = env();
  if (e.EMAIL_DRIVER === "log") {
    if (process.env.VERCEL) {
      // Trên Vercel không ghi file được: in email ra Runtime Logs để xem khi demo
      console.log(`[email:log] to=${to} | ${mail.subject}\n${mail.text}`);
      return;
    }
    const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), e.LOCAL_DATA_DIR);
    await mkdir(dir, { recursive: true });
    await appendFile(
      path.join(dir, "outbox.jsonl"),
      JSON.stringify({ at: new Date().toISOString(), to, subject: mail.subject, text: mail.text }) + "\n",
    );
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: e.EMAIL_FROM, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
