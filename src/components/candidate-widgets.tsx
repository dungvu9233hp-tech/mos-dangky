"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cancelHold, uploadReceipt, type FormState } from "@/app/(site)/actions";
import { compressReceipt, type CompressResult } from "@/lib/compress-image";
import { Alert, Button } from "./ui";

export function Countdown({ until }: { until: string }) {
  const router = useRouter();
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, end - Date.now());
      setLeft(l);
      if (l === 0) {
        clearInterval(t);
        setTimeout(() => router.refresh(), 1500);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [end, router]);
  const total = Math.floor(left / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const text = h > 0 ? `${h} giờ ${String(m).padStart(2, "0")} phút` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return (
    <span className={`font-bold tabular-nums ${total < 180 ? "text-danger" : "text-warn"}`} aria-live="off" data-testid="countdown">
      {left === 0 ? "Hết giờ" : text}
    </span>
  );
}

export function CopyButton({ value, label = "Sao chép" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* trình duyệt chặn clipboard */
        }
      }}
      className="rounded border border-line bg-white px-2 py-0.5 text-xs font-semibold text-ink-2 hover:bg-[#f6f8fa]"
    >
      {done ? "Đã chép" : label}
    </button>
  );
}

function sizeText(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ReceiptForm({ id, replacing }: { id: string; replacing?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(uploadReceipt, { ok: false });
  const [name, setName] = useState("");
  const [prepared, setPrepared] = useState<CompressResult | null>(null);
  const [preparing, setPreparing] = useState(false);

  async function onPick(file: File | undefined) {
    setPrepared(null);
    setName(file?.name ?? "");
    if (!file) return;
    setPreparing(true);
    try {
      setPrepared(await compressReceipt(file));
    } finally {
      setPreparing(false);
    }
  }

  return (
    <form
      action={(fd) => {
        // Gửi bản đã nén thay cho tệp gốc (nếu nén được)
        if (prepared?.compressed) fd.set("receipt", prepared.file, prepared.file.name);
        action(fd);
      }}
      className="space-y-3"
    >
      <input type="hidden" name="id" value={id} />
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="ok">{state.message}</Alert>}
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-bk)] border-2 border-dashed border-line bg-[#fafbfc] px-4 py-6 text-center text-sm hover:border-bk-red/50">
        <span className="font-semibold">{name || (replacing ? "Chọn ảnh biên lai khác" : "Chọn ảnh biên lai chuyển khoản")}</span>
        <span className="text-xs text-ink-2">JPG, PNG, WEBP hoặc PDF · tối đa 5 MB · ảnh được tự nén trước khi gửi</span>
        {prepared?.compressed && (
          <span className="text-xs text-ok" data-testid="receipt-compressed">
            Đã nén {sizeText(prepared.originalBytes)} → {sizeText(prepared.file.size)}
          </span>
        )}
        <input
          type="file"
          name="receipt"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          required
          className="sr-only"
          aria-label="Ảnh biên lai"
          onChange={(e) => onPick(e.target.files?.[0])}
        />
      </label>
      <Button type="submit" disabled={pending || preparing || !name} className="w-full">
        {preparing ? "Đang xử lý ảnh…" : pending ? "Đang tải lên…" : replacing ? "Gửi lại biên lai" : "Gửi biên lai"}
      </Button>
    </form>
  );
}

export function CancelHoldButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(cancelHold, { ok: false });
  const [ask, setAsk] = useState(false);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      {ask ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Hủy giữ chỗ này?</span>
          <Button type="submit" variant="danger" size="sm" disabled={pending}>
            {pending ? "Đang hủy…" : "Xác nhận hủy"}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAsk(false)}>
            Không
          </Button>
        </div>
      ) : (
        <Button type="button" variant="ghost" size="sm" onClick={() => setAsk(true)}>
          Hủy đăng ký
        </Button>
      )}
    </form>
  );
}
