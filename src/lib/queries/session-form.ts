import "server-only";
import { toLocalInput } from "../format";
import type { SessionFormDefaults } from "@/components/admin/session-form";
import type { AdminSessionRow } from "./admin";

export function defaultsFromSession(s: AdminSessionRow, keepId: boolean): SessionFormDefaults {
  const start = toLocalInput(s.starts_at);
  return {
    id: keepId ? s.id : undefined,
    venue_id: s.venue_id,
    subject_ids: s.subjects.map((x) => x.id),
    date: keepId ? start.slice(0, 10) : "",
    start_time: start.slice(11, 16),
    duration_min: Math.round((new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()) / 60000),
    capacity: s.capacity,
    fee: s.fee == null ? "" : String(s.fee),
    reg_opens_at: keepId ? toLocalInput(s.reg_opens_at) : toLocalInput(new Date()),
    reg_closes_at: keepId ? toLocalInput(s.reg_closes_at) : "",
    waitlist_enabled: s.waitlist_enabled,
    note: s.note ?? "",
  };
}
