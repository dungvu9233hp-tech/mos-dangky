"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { bulkCapacity } from "@/app/admin/actions";
import type { AdminSessionRow } from "@/lib/queries/admin";
import { ERROR_MESSAGES } from "@/lib/errors";
import { SESSION_STATUS, fmtSessionTime } from "@/lib/format";
import { Alert, Badge, Button, Input, Select } from "../ui";
import { CapacityEditor } from "./capacity-editor";

interface PreviewRow {
  session_id: string;
  old_capacity: number;
  new_capacity: number;
  seats_taken: number;
  problem: string | null;
}

export function SessionsTable({ rows }: { rows: AdminSessionRow[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<"set" | "delta">("delta");
  const [value, setValue] = useState("5");
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const editable = rows.filter((r) => !["finalized", "cancelled"].includes(r.status));

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      setPreview(null);
      return n;
    });

  const run = (apply: boolean) =>
    start(async () => {
      setMsg(null);
      const res = await bulkCapacity([...selected], mode, Number(value), apply);
      if (!res.ok) {
        setMsg({ ok: false, text: res.error ?? "Lỗi" });
        return;
      }
      if (apply) {
        setMsg({ ok: true, text: res.message ?? "Đã cập nhật" });
        setPreview(null);
        setSelected(new Set());
      } else {
        setPreview(res.data as PreviewRow[]);
      }
    });

  const byId = new Map(rows.map((r) => [r.id, r]));
  return (
    <div className="space-y-3">
      {selected.size > 0 && (
        <div className="space-y-3 rounded-[var(--radius-bk)] border border-bk-red/30 bg-bk-red-50 p-3" data-testid="bulk-panel">
          <div className="flex flex-wrap items-end gap-2">
            <p className="mr-2 self-center text-sm font-semibold">Đã chọn {selected.size} ca</p>
            <Select aria-label="Kiểu chỉnh" value={mode} onChange={(e) => { setMode(e.target.value as "set" | "delta"); setPreview(null); }} className="w-auto">
              <option value="delta">Cộng/trừ</option>
              <option value="set">Đặt bằng</option>
            </Select>
            <Input aria-label="Giá trị" value={value} onChange={(e) => { setValue(e.target.value.replace(/[^\d-]/g, "")); setPreview(null); }} className="w-24" />
            <Button type="button" variant="secondary" size="md" disabled={pending} onClick={() => run(false)}>Xem trước</Button>
            <Button type="button" disabled={pending || !preview || preview.some((p) => p.problem)} onClick={() => run(true)}>
              Áp dụng
            </Button>
            <Button type="button" variant="ghost" onClick={() => { setSelected(new Set()); setPreview(null); }}>Bỏ chọn</Button>
          </div>
          {preview && (
            <ul className="space-y-1 text-sm">
              {preview.map((p) => {
                const r = byId.get(p.session_id);
                return (
                  <li key={p.session_id} className={p.problem ? "text-danger" : ""}>
                    {r && fmtSessionTime(r.starts_at, r.ends_at)} · {r?.venue_name}: {p.old_capacity} → <b>{p.new_capacity}</b>
                    {p.problem && ` – ${ERROR_MESSAGES[p.problem] ?? p.problem}`}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {msg && <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert>}

      <div className="overflow-x-auto rounded-[var(--radius-bk)] border border-line bg-white">
        <table className="bk-table" data-testid="admin-sessions">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả"
                  className="h-4 w-4 accent-bk-red"
                  checked={editable.length > 0 && selected.size === editable.length}
                  onChange={(e) => { setSelected(e.target.checked ? new Set(editable.map((r) => r.id)) : new Set()); setPreview(null); }}
                />
              </th>
              <th>Ca thi</th>
              <th>Môn thi</th>
              <th>Phòng</th>
              <th>Tổng slot</th>
              <th className="num">Còn trống</th>
              <th>Đã chiếm</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const locked = ["finalized", "cancelled"].includes(r.status);
              const left = r.capacity - r.seats_taken;
              const st = SESSION_STATUS[r.status];
              return (
                <tr key={r.id} data-session-id={r.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label="Chọn ca"
                      className="h-4 w-4 accent-bk-red"
                      disabled={locked}
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                    />
                  </td>
                  <td className="whitespace-nowrap">
                    <Link href={`/admin/ca-thi/${r.id}`} className="font-medium hover:text-bk-red">
                      {fmtSessionTime(r.starts_at, r.ends_at)}
                    </Link>
                    <span className="mt-1 block"><Badge tone={st.tone}>{st.label}</Badge></span>
                  </td>
                  <td className="min-w-48 text-xs leading-5">{r.subjects.map((s) => s.name).join(", ")}</td>
                  <td className="whitespace-nowrap">
                    {r.venue_name}
                    <span className="block text-xs text-ink-2">tối đa {r.max_capacity}</span>
                  </td>
                  <td>
                    <CapacityEditor id={r.id} capacity={r.capacity} version={r.version} taken={r.seats_taken} maxCapacity={r.max_capacity} locked={locked} />
                  </td>
                  <td className={`num text-lg font-bold ${left === 0 ? "text-danger" : ""}`}>{left}</td>
                  <td className="whitespace-nowrap text-xs leading-5">
                    <span className="block"><b className="text-ok">{r.confirmed}</b> xác nhận</span>
                    <span className="block"><b className="text-info">{r.reviewing}</b> chờ duyệt</span>
                    <span className="block"><b className="text-warn">{r.held}</b> giữ chỗ</span>
                    {r.waiting > 0 && <span className="block"><b>{r.waiting}</b> trong hàng chờ</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
