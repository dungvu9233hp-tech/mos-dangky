"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Badge, buttonClass } from "./ui";
import { LEVEL_LABEL, fmtMoney, fmtSessionTime, publicSessionState } from "@/lib/format";
import type { PublicSession } from "@/lib/queries/public";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Seats = Record<string, { capacity: number; seats_taken: number; status: string }>;

/** Theo dõi số slot: Supabase Realtime (nếu cấu hình) + hỏi lại máy chủ mỗi 15 giây. */
export function useLiveSeats(sessions: PublicSession[]): Seats {
  const initial = useMemo(
    () => Object.fromEntries(sessions.map((s) => [s.id, { capacity: s.capacity, seats_taken: s.seats_taken, status: s.status }])),
    [sessions],
  );
  const [seats, setSeats] = useState<Seats>(initial);
  const [prevInitial, setPrevInitial] = useState(initial);
  if (prevInitial !== initial) {
    // máy chủ vừa gửi dữ liệu mới hơn (vd. sau khi lọc) – đồng bộ lại khi render
    setPrevInitial(initial);
    setSeats(initial);
  }
  const idsKey = sessions.map((s) => s.id).join(",");

  useEffect(() => {
    if (!idsKey) return;
    let stopped = false;
    const refresh = async () => {
      try {
        const res = await fetch(`/api/availability?ids=${idsKey}`, { cache: "no-store" });
        if (!res.ok || stopped) return;
        const rows: { id: string; capacity: number; seats_taken: number; status: string }[] = await res.json();
        setSeats((prev) => ({ ...prev, ...Object.fromEntries(rows.map((r) => [r.id, r])) }));
      } catch {
        /* mạng chập chờn: thử lại lượt sau */
      }
    };
    const timer = setInterval(refresh, 15_000);
    const onFocus = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onFocus);

    const supa = supabaseBrowser();
    const ids = new Set(idsKey.split(","));
    const channel = supa
      ?.channel("sessions-seats")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "sessions" }, (payload: { new: unknown }) => {
        const r = payload.new as { id: string; capacity: number; seats_taken: number; status: string };
        if (ids.has(r.id)) setSeats((prev) => ({ ...prev, [r.id]: { capacity: r.capacity, seats_taken: r.seats_taken, status: r.status } }));
      })
      .subscribe();

    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
      if (channel) supa?.removeChannel(channel);
    };
  }, [idsKey]);

  return seats;
}

export function SeatMeter({ capacity, taken }: { capacity: number; taken: number }) {
  const left = Math.max(capacity - taken, 0);
  const ratio = capacity ? left / capacity : 0;
  const tone = left === 0 ? "bg-danger" : ratio < 0.2 ? "bg-warn" : "bg-ok";
  return (
    <div className="min-w-24">
      <p className={clsx("text-sm font-semibold tabular-nums", left === 0 ? "text-danger" : ratio < 0.2 ? "text-warn" : "text-ink")}>
        {left}
        <span className="font-normal text-ink-2"> / {capacity} chỗ</span>
      </p>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line-soft" aria-hidden="true">
        <div className={clsx("h-full rounded-full", tone)} style={{ width: `${Math.min(100, (taken / Math.max(capacity, 1)) * 100)}%` }} />
      </div>
    </div>
  );
}

function subjectLine(s: PublicSession) {
  return s.subjects.map((x) => x.name).join(", ");
}

function feeText(s: PublicSession) {
  const fees = [...new Set(s.subjects.map((x) => x.fee))];
  return fees.length === 1 ? fmtMoney(fees[0]) : `${fmtMoney(Math.min(...fees))} – ${fmtMoney(Math.max(...fees))}`;
}

export function SessionList({ sessions }: { sessions: PublicSession[] }) {
  const seats = useLiveSeats(sessions);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      {/* Máy tính: bảng */}
      <div className="hidden overflow-x-auto rounded-[var(--radius-bk)] border border-line bg-white md:block">
        <table className="bk-table" data-testid="session-table">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Môn thi</th>
              <th>Phòng thi</th>
              <th className="num">Lệ phí</th>
              <th>Còn trống</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => {
              const live = { ...s, ...seats[s.id] };
              const st = publicSessionState(live, now);
              return (
                <tr key={s.id} data-session-id={s.id}>
                  <td className="whitespace-nowrap font-medium">{fmtSessionTime(s.starts_at, s.ends_at)}</td>
                  <td>
                    {s.subjects.map((x) => (
                      <div key={x.id} className="flex items-center gap-1.5">
                        <span>{x.name}</span>
                        {x.level === "expert" && <Badge tone="info">{LEVEL_LABEL.expert}</Badge>}
                      </div>
                    ))}
                  </td>
                  <td>
                    {s.venue_name}
                    {s.building && <span className="text-ink-2"> · {s.building}</span>}
                  </td>
                  <td className="num whitespace-nowrap">{feeText(s)}</td>
                  <td>
                    <SeatMeter capacity={live.capacity} taken={live.seats_taken} />
                  </td>
                  <td>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </td>
                  <td className="text-right">
                    {st.canRegister || st.canWaitlist ? (
                      <Link href={`/dang-ky/${s.id}`} className={buttonClass(st.canRegister ? "primary" : "secondary", "sm")}>
                        {st.canRegister ? "Đăng ký" : "Vào danh sách chờ"}
                      </Link>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Điện thoại: thẻ */}
      <ul className="space-y-3 md:hidden">
        {sessions.map((s) => {
          const live = { ...s, ...seats[s.id] };
          const st = publicSessionState(live, now);
          return (
            <li key={s.id} className="rounded-[var(--radius-bk)] border border-line bg-white p-4" data-session-id={s.id}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{fmtSessionTime(s.starts_at, s.ends_at)}</p>
                <Badge tone={st.tone}>{st.label}</Badge>
              </div>
              <p className="mt-1 text-sm">{subjectLine(s)}</p>
              <p className="text-sm text-ink-2">
                {s.venue_name}
                {s.building && ` · ${s.building}`} · {feeText(s)}
              </p>
              <div className="mt-3 flex items-end justify-between gap-3">
                <SeatMeter capacity={live.capacity} taken={live.seats_taken} />
                {(st.canRegister || st.canWaitlist) && (
                  <Link href={`/dang-ky/${s.id}`} className={buttonClass(st.canRegister ? "primary" : "secondary", "sm")}>
                    {st.canRegister ? "Đăng ký" : "Danh sách chờ"}
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
