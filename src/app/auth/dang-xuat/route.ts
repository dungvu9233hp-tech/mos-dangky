import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { DEV_COOKIE } from "@/lib/auth";
import { createSupabaseServer } from "@/lib/supabase/server";

export async function POST() {
  if (env().AUTH_MODE === "dev") {
    (await cookies()).delete(DEV_COOKIE);
  } else {
    const supabase = await createSupabaseServer();
    await supabase.auth.signOut();
  }
  return NextResponse.redirect(`${env().APP_URL}/`, { status: 303 });
}
