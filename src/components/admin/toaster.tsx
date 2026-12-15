"use client";
import { useEffect, useState } from "react";

const EVENT = "mos-admin-toast";

/** Phát thông báo nổi – vẫn hiện kể cả khi phần tử gọi nó đã biến mất khỏi danh sách. */
export function toast(text: string, ok = true) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { text, ok } }));
}

export function Toaster() {
  const [items, setItems] = useState<{ id: number; text: string; ok: boolean }[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const { text, ok } = (e as CustomEvent<{ text: string; ok: boolean }>).detail;
      const id = ++n;
      setItems((s) => [...s.slice(-3), { id, text, ok }]);
      setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4500);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto rounded-[var(--radius-bk)] px-4 py-3 text-sm font-semibold text-white shadow-lg ${t.ok ? "bg-ok" : "bg-danger"}`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
