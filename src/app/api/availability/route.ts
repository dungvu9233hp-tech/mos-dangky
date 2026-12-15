import { connection } from "next/server";
import { listAvailability } from "@/lib/queries/public";

export async function GET(request: Request) {
  await connection();
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean);
  const rows = await listAvailability(ids);
  return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
}
