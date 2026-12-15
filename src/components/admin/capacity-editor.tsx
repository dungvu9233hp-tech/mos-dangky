"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { setCapacity } from "@/app/admin/actions";

interface Props {
  id: string;
  capacity: number;
  version: number;
  taken: number;
  maxCapacity: number;
  locked: boolean;
}

/** Sửa slot tại chỗ: −1 / +1 / +5 hoặc gõ số rồi Enter. Có hoàn tác 10 giây. */
export function CapacityEditor({ id, capacity, version, taken, maxCapacity, locked }: Props) {
  const router = useRouter();
  const [cap, setCap] = useState(capacity);
  const [ver, setVer] = useState(version);
  const [draft, setDraft] = useState(String(capacity));
  const [msg, setMsg] = useState<{ ok: boolean; text: string; undo?: number } | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [prev, setPrev] = useState({ capacity, version });
  if (prev.capacity !== capacity || prev.version !== version) {
    // trang vừa tải lại giá trị mới từ máy chủ
    setPrev({ capacity, version });
    setCap(capacity);
    setVer(version);
    setDraft(String(capacity));
  }

  if (locked) return <span className="font-semibold tabular-nums">{capacity}</span>;

  const commit = (next: number, isUndo = false) => {
    if (!Number.isInteger(next) || next === cap) {
      setDraft(String(cap));
      return;
    }
    const old = cap;
    start(async () => {
      const res = await setCapacity(id, next, ver);
      if (timer.current) clearTimeout(timer.current);
      if (res.ok) {
        const d = res.data as { capacity: number; version: number };
        setCap(d.capacity);
        setVer(d.version);
        setDraft(String(d.capacity));
        setMsg({ ok: true, text: `Đã lưu ${old} → ${d.capacity}`, undo: isUndo ? undefined : old });
        timer.current = setTimeout(() => setMsg(null), 10_000);
      } else {
        setDraft(String(cap));
        setMsg({ ok: false, text: res.error ?? "Lỗi" });
        if (res.code === "STALE") router.refresh();
      }
    });
  };

  const btn = "h-8 min-w-8 rounded border border-line bg-white px-1.5 text-sm font-semibold hover:bg-[#f6f8fa] disabled:opacity-40";
  return (
    <div className="min-w-44">
      <div className="flex items-center gap-1" data-testid={`capacity-${id}`}>
        <button type="button" className={btn} aria-label="Giảm 1 slot" disabled={pending || cap - 1 < taken} onClick={() => commit(cap - 1)}>
          −1
        </button>
        <input
          aria-label="Tổng slot"
          inputMode="numeric"
          value={draft}
          disabled={pending}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit(Number(draft));
            if (e.key === "Escape") setDraft(String(cap));
          }}
          onBlur={() => commit(Number(draft))}
          className={clsx(
            "h-8 w-14 rounded border border-line text-center text-sm font-semibold tabular-nums focus:border-bk-red focus:outline-none",
            cap > maxCapacity && "border-warn",
          )}
        />
        <button type="button" className={btn} aria-label="Tăng 1 slot" disabled={pending} onClick={() => commit(cap + 1)}>
          +1
        </button>
        <button type="button" className={btn} aria-label="Tăng 5 slot" disabled={pending} onClick={() => commit(cap + 5)}>
          +5
        </button>
      </div>
      {msg && (
        <p className={clsx("mt-1 text-xs", msg.ok ? "text-ok" : "text-danger")} role="status">
          {msg.text}
          {msg.undo !== undefined && (
            <button type="button" className="ml-2 font-semibold underline" onClick={() => commit(msg.undo!, true)}>
              Hoàn tác
            </button>
          )}
        </p>
      )}
    </div>
  );
}
