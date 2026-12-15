export interface BankInfo {
  bank_bin: string;
  bank_name?: string;
  account_no: string;
  account_name: string;
}

export function bankConfigured(b: Partial<BankInfo> | null | undefined): b is BankInfo {
  return Boolean(b?.bank_bin && b?.account_no && b?.account_name);
}

/** Ảnh mã VietQR (Napas 247) qua dịch vụ img.vietqr.io – không cần tích hợp ngân hàng. */
export function vietQrImageUrl(bank: BankInfo, amount: number, content: string): string {
  const params = new URLSearchParams({
    amount: String(amount),
    addInfo: content,
    accountName: bank.account_name,
  });
  return `https://img.vietqr.io/image/${encodeURIComponent(bank.bank_bin)}-${encodeURIComponent(
    bank.account_no,
  )}-compact2.png?${params.toString()}`;
}

/** Tìm mã đăng ký trong nội dung chuyển khoản (ngân hàng hay bỏ dấu cách). */
export function extractRegCode(content: string | null | undefined): string | null {
  const m = /MOS\s*([2-9A-HJ-NP-Z]{6})/i.exec(content ?? "");
  return m ? m[1].toUpperCase() : null;
}
