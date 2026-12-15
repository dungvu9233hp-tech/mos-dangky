import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "../db";
import type { BankInfo } from "../vietqr";

export interface AppSettings {
  hold_minutes: number;
  waitlist_hold_hours: number;
  allowed_email_domains: string[];
  bootstrap_super_admins: string[];
  bank: BankInfo & { bank_name?: string };
  club: { name: string; email?: string; phone?: string; facebook?: string; address?: string };
  announcement: { enabled: boolean; text: string };
  guide_markdown: string;
  registration_close_days: number;
  export_columns: string[] | null;
}

const DEFAULTS: AppSettings = {
  hold_minutes: 15,
  waitlist_hold_hours: 12,
  allowed_email_domains: ["sis.hust.edu.vn", "hust.edu.vn"],
  bootstrap_super_admins: [],
  bank: { bank_bin: "", bank_name: "", account_no: "", account_name: "" },
  club: { name: "CLB" },
  announcement: { enabled: false, text: "" },
  guide_markdown: "",
  registration_close_days: 3,
  export_columns: null,
};

/** Cấu hình hệ thống (không chứa bí mật). Đọc một lần mỗi request. */
export const getSettings = cache(async (): Promise<AppSettings> => {
  await connection();
  const rows = await db()<{ key: string; value: unknown }[]>`select key, value from settings`;
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out as unknown as AppSettings;
});
