import { connection } from "next/server";
import { getViewer, hasRole } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { openReceipt } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  await connection();
  const v = await getViewer();
  if (!v || !hasRole(v.profile, "admin")) return new Response("Forbidden", { status: 403 });
  const { paymentId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return new Response("Not found", { status: 404 });
  const rows = await withUser(v.claims, (tx) => tx`select receipt_path from payments where id = ${paymentId}`);
  const path = rows[0]?.receipt_path as string | undefined;
  if (!path) return new Response("Not found", { status: 404 });
  const f = await openReceipt(path);
  if ("redirect" in f) return Response.redirect(f.redirect, 302);
  return new Response(new Uint8Array(f.body), {
    headers: { "Content-Type": f.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
