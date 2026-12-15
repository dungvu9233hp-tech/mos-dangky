import { after, connection } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { processOutbox } from "@/lib/email/outbox";
import { safeEqual } from "@/lib/secure-compare";

/**
 * Webhook biến động số dư (định dạng SePay; cũng nhận {id, amount, content}).
 * Cấu hình trên SePay: URL = <APP_URL>/api/webhooks/payment, xác thực "API Key" = PAYMENT_WEBHOOK_API_KEY.
 * SePay gửi header "Authorization: Apikey <key>".
 */
export async function POST(request: Request) {
  await connection();
  const key = env().PAYMENT_WEBHOOK_API_KEY;
  if (!key) return Response.json({ success: false, error: "webhook disabled" }, { status: 404 });
  const auth = request.headers.get("authorization") ?? "";
  const given = auth.replace(/^(Apikey|Bearer)\s+/i, "");
  if (!safeEqual(given, key)) return Response.json({ success: false, error: "unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ success: false, error: "invalid json" }, { status: 400 });
  }
  if (body.transferType && body.transferType !== "in") return Response.json({ success: true, result: "ignored" });

  const txId = String(body.id ?? body.referenceCode ?? "").trim();
  const amount = Math.round(Number(body.transferAmount ?? body.amount));
  const content = String(body.content ?? body.description ?? "");
  if (!txId || !Number.isFinite(amount) || amount <= 0) {
    return Response.json({ success: false, error: "missing id/amount" }, { status: 400 });
  }

  const [{ result }] = await db()`
    select confirm_bank_transfer(${txId}, ${amount}, ${content}, ${db().json(body as never)}) as result`;
  if (result === "confirmed") {
    after(async () => {
      try {
        await processOutbox();
      } catch (e) {
        console.error("[outbox]", e);
      }
    });
  }
  return Response.json({ success: true, result });
}
