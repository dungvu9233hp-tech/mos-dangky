import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_MODE: z.enum(["supabase", "dev"]).default("supabase"),
  /** Cách đăng nhập khi AUTH_MODE=supabase, phân tách bằng dấu phẩy: "password" (email trường + mật khẩu),
   *  "email" (mã gửi về email), "microsoft". Mặc định: password. */
  LOGIN_METHODS: z
    .string()
    .default("password")
    .transform((v) =>
      v.split(",").map((x) => x.trim().toLowerCase()).filter((x) => x === "password" || x === "email" || x === "microsoft"),
    ),
  DEV_LOGIN_SECRET: z.string().min(32).optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  STORAGE_DRIVER: z.enum(["supabase", "local"]).default("supabase"),
  LOCAL_DATA_DIR: z.string().default(".data"),
  EMAIL_DRIVER: z.enum(["resend", "log"]).default("resend"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("CLB MOS <no-reply@example.com>"),
  QR_HMAC_SECRET: z.string().min(32),
  PAYMENT_WEBHOOK_API_KEY: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  DB_POOL_MAX: z.coerce.number().int().positive().default(5),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      "Thiếu/sai biến môi trường: " +
        parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  }
  const e = parsed.data;
  if (e.AUTH_MODE === "dev") {
    if (process.env.VERCEL_ENV === "production") {
      throw new Error("AUTH_MODE=dev không được phép trên môi trường production.");
    }
    if (!e.DEV_LOGIN_SECRET) throw new Error("AUTH_MODE=dev cần DEV_LOGIN_SECRET (>= 32 ký tự).");
  } else if (!e.NEXT_PUBLIC_SUPABASE_URL || !e.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("AUTH_MODE=supabase cần NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  if (e.STORAGE_DRIVER === "supabase" && (!e.NEXT_PUBLIC_SUPABASE_URL || !e.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error("STORAGE_DRIVER=supabase cần NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY.");
  }
  if (e.EMAIL_DRIVER === "resend" && !e.RESEND_API_KEY) {
    throw new Error("EMAIL_DRIVER=resend cần RESEND_API_KEY.");
  }
  cached = e;
  return e;
}
