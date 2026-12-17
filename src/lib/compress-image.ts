/**
 * Nén ảnh biên lai ngay trên trình duyệt trước khi tải lên, để 1 GB lưu trữ của
 * Supabase Free chứa được hàng nghìn biên lai thay vì vài trăm.
 *
 * - Chỉ xử lý JPG/PNG/WEBP; PDF và tệp không đọc được giữ nguyên (server vẫn kiểm tra).
 * - Cạnh dài tối đa 1800 px: ảnh chụp màn hình app ngân hàng vẫn đọc rõ chữ.
 * - Xuất JPEG, giảm dần chất lượng cho tới khi ≤ TARGET_BYTES.
 * - Nếu bản nén không nhỏ hơn bản gốc thì dùng bản gốc.
 */

export const RECEIPT_MAX_EDGE = 1800;
export const RECEIPT_TARGET_BYTES = 400 * 1024;
const QUALITIES = [0.82, 0.72, 0.62, 0.52];
const COMPRESSIBLE = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Kích thước mới sao cho cạnh dài nhất ≤ maxEdge, giữ tỉ lệ, không phóng to. */
export function fitWithin(width: number, height: number, maxEdge = RECEIPT_MAX_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Đổi đuôi tên tệp sang .jpg. */
export function jpgName(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, "") || "bien-lai";
  return `${base}.jpg`;
}

export interface CompressResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

export async function compressReceipt(file: File): Promise<CompressResult> {
  const keep: CompressResult = { file, compressed: false, originalBytes: file.size };
  if (!COMPRESSIBLE.has(file.type) || typeof createImageBitmap !== "function") return keep;

  let bitmap: ImageBitmap;
  try {
    // imageOrientation: xoay đúng chiều theo EXIF của ảnh chụp điện thoại
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return keep; // không phải ảnh hợp lệ – để server từ chối với thông báo rõ ràng
  }

  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return keep;
    // Nền trắng: PNG trong suốt chuyển sang JPEG không bị nền đen
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);

    let best: Blob | null = null;
    for (const q of QUALITIES) {
      const blob = await toBlob(canvas, q);
      if (!blob) break;
      best = blob;
      if (blob.size <= RECEIPT_TARGET_BYTES) break;
    }
    if (!best || best.size >= file.size) return keep;
    return {
      file: new File([best], jpgName(file.name), { type: "image/jpeg", lastModified: Date.now() }),
      compressed: true,
      originalBytes: file.size,
    };
  } catch {
    return keep;
  } finally {
    bitmap.close();
  }
}
