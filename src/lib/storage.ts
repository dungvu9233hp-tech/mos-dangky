import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";
import { AppError } from "./errors";
import { supabaseAdmin } from "./supabase/admin";

const BUCKET = "receipts";
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** Kiểm tra chữ ký tệp (magic bytes) thay vì tin vào tên/Content-Type. */
export function sniffType(buf: Uint8Array): string | null {
  const b = buf;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  return null;
}

/** Lưu biên lai vào "<userId>/<uuid>.<ext>". Trả về đường dẫn. */
export async function saveReceipt(userId: string, file: File): Promise<string> {
  if (!file || file.size === 0) throw new AppError("INVALID_INPUT");
  if (file.size > MAX_RECEIPT_BYTES) throw new AppError("FILE_TOO_LARGE");
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = sniffType(buf);
  if (!type) throw new AppError("FILE_TYPE");
  const key = `${userId}/${randomUUID()}.${TYPES[type]}`;

  if (env().STORAGE_DRIVER === "local") {
    const full = path.join(/*turbopackIgnore: true*/ process.cwd(), env().LOCAL_DATA_DIR, "uploads", key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, buf);
    return key;
  }
  const { error } = await supabaseAdmin().storage.from(BUCKET).upload(key, buf, { contentType: type, upsert: false });
  if (error) throw error;
  return key;
}

/** Đọc biên lai để admin xem: Supabase -> URL ký hạn 5 phút; local -> nội dung tệp. */
export async function openReceipt(key: string): Promise<{ redirect: string } | { body: Uint8Array; type: string }> {
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/.test(key)) throw new AppError("NOT_FOUND");
  if (env().STORAGE_DRIVER === "local") {
    const body = new Uint8Array(await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), env().LOCAL_DATA_DIR, "uploads", key)));
    return { body, type: sniffType(body) ?? "application/octet-stream" };
  }
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(key, 300);
  if (error || !data) throw error ?? new AppError("NOT_FOUND");
  return { redirect: data.signedUrl };
}
