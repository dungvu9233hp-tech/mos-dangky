import { createHmac, timingSafeEqual } from "node:crypto";

/** Mã QR trên phiếu dự thi: "<registrationId>.<chữ ký>" – không giả mạo được nếu không có khóa. */
export function signTicket(registrationId: string, secret: string): string {
  const sig = createHmac("sha256", secret).update(registrationId).digest("base64url").slice(0, 22);
  return `${registrationId}.${sig}`;
}

export function verifyTicket(token: string, secret: string): string | null {
  const trimmed = token.trim();
  const dot = trimmed.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = trimmed.slice(0, dot);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const expected = Buffer.from(signTicket(id, secret));
  const given = Buffer.from(trimmed);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return id;
}
