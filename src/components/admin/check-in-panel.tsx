"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { checkIn, lookupTicket } from "@/app/admin/actions";
import type { AdminRegRow } from "@/lib/queries/admin";
import { fmtDate } from "@/lib/format";
import { Alert, Badge, Button, Input } from "../ui";

type Detector = { detect(src: HTMLVideoElement): Promise<{ rawValue: string }[]> };

function barcodeDetector() {
  return (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
}

export function CheckInPanel({ sessionId, rows }: { sessionId: string; rows: AdminRegRow[] }) {
  const [att, setAtt] = useState<Record<string, string | null>>(() => Object.fromEntries(rows.map((r) => [r.id, r.attendance])));
  const [q, setQ] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [camera, setCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const mark = (id: string, a: "present" | "absent", label?: string) =>
    start(async () => {
      const prev = att[id];
      setAtt((s) => ({ ...s, [id]: a }));
      const res = await checkIn(id, a);
      if (!res.ok) {
        setAtt((s) => ({ ...s, [id]: prev }));
        setMsg({ ok: false, text: res.error ?? "Lỗi" });
      } else if (label) setMsg({ ok: true, text: label });
    });

  const lookup = (value: string) =>
    start(async () => {
      if (!value.trim()) return;
      const res = await lookupTicket(sessionId, value);
      if (!res.ok) {
        setMsg({ ok: false, text: res.error ?? "Không hợp lệ" });
        return;
      }
      const r = res.data as { id: string; code: string; full_name: string; dob: string; id_number: string };
      setCode("");
      mark(r.id, "present", `✓ ${r.full_name} (${r.code}) · sinh ${fmtDate(r.dob)} · CCCD …${String(r.id_number).slice(-4)} – đối chiếu giấy tờ`);
    });

  useEffect(() => {
    if (!camera) return;
    const BD = barcodeDetector();
    if (!BD) return;
    let stream: MediaStream | null = null;
    let stop = false;
    let last = "";
    const detector = new BD({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        while (!stop) {
          const codes = await detector.detect(videoRef.current).catch(() => []);
          const v = codes[0]?.rawValue;
          if (v && v !== last) {
            last = v;
            lookup(v);
          }
          await new Promise((r) => setTimeout(r, 400));
        }
      } catch {
        setMsg({ ok: false, text: "Không mở được camera." });
        setCamera(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  const present = Object.values(att).filter((x) => x === "present").length;
  const filtered = rows.filter((r) => {
    const s = q.trim().toLowerCase();
    return !s || [r.full_name, r.code, r.student_code, r.id_number].some((x) => String(x ?? "").toLowerCase().includes(s));
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-[var(--radius-bk)] border border-line bg-white p-4 md:grid-cols-[1fr_auto]">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            lookup(code);
          }}
        >
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Quét QR hoặc nhập mã đăng ký" aria-label="Mã đăng ký" autoFocus />
          <Button type="submit" disabled={pending}>Điểm danh</Button>
        </form>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            if (!camera && !barcodeDetector()) {
              setMsg({ ok: false, text: "Trình duyệt không hỗ trợ quét QR bằng camera (dùng Chrome trên Android hoặc nhập mã đăng ký)." });
              return;
            }
            setCamera((c) => !c);
          }}
        >
          {camera ? "Tắt camera" : "Quét bằng camera"}
        </Button>
        {camera && <video ref={videoRef} className="w-full max-w-sm rounded border border-line md:col-span-2" muted playsInline />}
      </div>
      {msg && <Alert tone={msg.ok ? "ok" : "danger"}>{msg.text}</Alert>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm"><b>{present}</b>/{rows.length} có mặt</p>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lọc theo tên, mã, MSSV" aria-label="Lọc" className="max-w-xs" />
      </div>
      <ul className="divide-y divide-line-soft rounded-[var(--radius-bk)] border border-line bg-white" data-testid="checkin-list">
        {filtered.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="font-semibold">{r.full_name} <span className="font-mono text-sm font-normal text-ink-2">{r.code}</span></p>
              <p className="text-xs text-ink-2">Sinh {fmtDate(r.dob)} · CCCD …{String(r.id_number ?? "").slice(-4)} · {r.subject_name}</p>
            </div>
            <div className="flex items-center gap-2">
              {att[r.id] === "present" && <Badge tone="ok">Có mặt</Badge>}
              {att[r.id] === "absent" && <Badge tone="danger">Vắng</Badge>}
              <Button size="sm" variant={att[r.id] === "present" ? "secondary" : "primary"} disabled={pending} onClick={() => mark(r.id, "present")}>Có mặt</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => mark(r.id, "absent")}>Vắng</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
