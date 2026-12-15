import { describe, expect, it } from "vitest";
import { renderEmail } from "./templates";

const ctx = { appUrl: "https://mos.example.vn", clubName: "CLB Tin học <BK>" };
const p = {
  code: "ABC234", registration_id: "r1", full_name: "Nguyễn Văn A", subject: "Excel 365",
  starts_at: "2026-12-19T01:00:00Z", ends_at: "2026-12-19T01:50:00Z", venue: "P.301 – D9", fee: 800000,
  hold_expires_at: "2026-12-15T12:30:00Z", transfer_content: "MOS ABC234",
};

describe("email templates", () => {
  it.each(["hold_created", "waitlist_invited", "confirmed", "hold_expired", "rejected", "cancelled_by_admin",
    "session_cancelled", "moved", "reminder"])("%s render được", (t) => {
    const m = renderEmail(t, { ...p, reason: "Sai số tiền" }, ctx);
    expect(m.subject).toContain("ABC234");
    expect(m.html).toContain("Nguyễn Văn A");
    expect(m.html).toContain("CLB Tin học &lt;BK&gt;");
    expect(m.text.length).toBeGreaterThan(20);
  });
  it("email giữ chỗ có nội dung CK, hạn theo giờ VN và link", () => {
    const m = renderEmail("hold_created", p, ctx);
    expect(m.html).toContain("MOS ABC234");
    expect(m.html).toContain("15/12/2026 19:30");
    expect(m.html).toContain("https://mos.example.vn/dang-ky-cua-toi/r1");
    expect(m.html).toContain("Thứ Bảy, 19/12/2026 · 08:00–08:50");
  });
  it("chống chèn HTML", () => {
    const m = renderEmail("rejected", { ...p, reason: "<script>x</script>" }, ctx);
    expect(m.html).not.toContain("<script>");
  });
});
