import { fmtDateTime, fmtMoney, fmtSessionTime } from "../format";

export interface EmailPayload {
  code?: string;
  registration_id?: string;
  full_name?: string;
  subject?: string;
  starts_at?: string;
  ends_at?: string;
  venue?: string;
  fee?: number;
  hold_expires_at?: string | null;
  transfer_content?: string;
  reason?: string | null;
  [k: string]: unknown;
}

export interface EmailContext {
  appUrl: string;
  clubName: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(ctx: EmailContext, title: string, paragraphs: string[], cta?: { href: string; label: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.55">${p}</p>`).join("");
  const button = cta
    ? `<p style="margin:20px 0"><a href="${esc(cta.href)}" style="background:#b3122a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block;font-weight:600">${esc(cta.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2328">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e3e5e8">
<tr><td style="background:#b3122a;color:#fff;padding:16px 24px;font-size:16px;font-weight:700">${esc(ctx.clubName)} · Đăng ký thi MOS</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:18px;margin:0 0 16px">${esc(title)}</h1>${body}${button}
<p style="margin:24px 0 0;font-size:12px;color:#57606a">Email tự động, vui lòng không trả lời. Cần hỗ trợ, liên hệ ${esc(ctx.clubName)}.</p></td></tr>
</table></td></tr></table></body></html>`;
}

function detailBlock(p: EmailPayload) {
  const rows: [string, string][] = [
    ["Mã đăng ký", p.code ?? ""],
    ["Môn thi", p.subject ?? ""],
    ["Thời gian", p.starts_at && p.ends_at ? fmtSessionTime(p.starts_at, p.ends_at) : ""],
    ["Địa điểm", p.venue ?? ""],
    ["Lệ phí", fmtMoney(p.fee ?? null)],
  ];
  return (
    `<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:4px 0 12px">` +
    rows.map(([k, v]) => `<tr><td style="color:#57606a;padding-left:0">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join("") +
    `</table>`
  );
}

function textOf(lines: string[]) {
  return lines.filter(Boolean).join("\n");
}

export function renderEmail(template: string, p: EmailPayload, ctx: EmailContext): RenderedEmail {
  const hello = `Chào ${esc(p.full_name || "bạn")},`;
  const myUrl = `${ctx.appUrl}/dang-ky-cua-toi/${p.registration_id ?? ""}`;
  const plainDetail = textOf([
    `Mã đăng ký: ${p.code ?? ""}`,
    `Môn thi: ${p.subject ?? ""}`,
    p.starts_at && p.ends_at ? `Thời gian: ${fmtSessionTime(p.starts_at, p.ends_at)}` : "",
    `Địa điểm: ${p.venue ?? ""}`,
    `Lệ phí: ${fmtMoney(p.fee ?? null)}`,
  ]);

  switch (template) {
    case "hold_created":
    case "waitlist_invited": {
      const invited = template === "waitlist_invited";
      const title = invited ? "Đã có chỗ cho bạn từ danh sách chờ" : "Đã giữ chỗ – vui lòng thanh toán";
      const deadline = fmtDateTime(p.hold_expires_at ?? null);
      const paras = [
        hello,
        invited
          ? "Một chỗ vừa trống ở ca thi bạn đăng ký chờ và hệ thống đã giữ chỗ cho bạn."
          : "Hệ thống đã giữ chỗ cho bạn ở ca thi dưới đây.",
        detailBlock(p),
        `Vui lòng chuyển khoản đúng số tiền với nội dung <b>${esc(p.transfer_content)}</b> và tải biên lai trước <b>${esc(deadline)}</b>. Quá hạn, chỗ sẽ được trả lại cho người khác.`,
      ];
      return {
        subject: `[MOS] ${invited ? "Có chỗ từ danh sách chờ" : "Đã giữ chỗ"} – mã ${p.code}`,
        html: layout(ctx, title, paras, { href: myUrl, label: "Thanh toán & tải biên lai" }),
        text: textOf([`Chào ${p.full_name || "bạn"},`, title, plainDetail,
          `Nội dung chuyển khoản: ${p.transfer_content}`, `Hạn thanh toán: ${deadline}`, myUrl]),
      };
    }
    case "confirmed":
      return {
        subject: `[MOS] Đăng ký đã được xác nhận – mã ${p.code}`,
        html: layout(ctx, "Đăng ký đã được xác nhận", [
          hello,
          "Thanh toán của bạn đã được xác nhận. Bạn có thể tải phiếu dự thi ngay bây giờ.",
          detailBlock(p),
          "Ngày thi mang theo <b>bản gốc CCCD/hộ chiếu còn hạn</b> và phiếu dự thi, có mặt trước giờ thi 30 phút. Họ tên, ngày sinh, số giấy tờ phải khớp với giấy tờ mang theo.",
        ], { href: myUrl, label: "Tải phiếu dự thi" }),
        text: textOf([`Chào ${p.full_name || "bạn"},`, "Đăng ký đã được xác nhận.", plainDetail, myUrl]),
      };
    case "hold_expired":
      return {
        subject: `[MOS] Hết thời gian giữ chỗ – mã ${p.code}`,
        html: layout(ctx, "Đã hết thời gian giữ chỗ", [
          hello, "Đăng ký dưới đây đã hết thời gian giữ chỗ vì chưa có biên lai thanh toán, và chỗ đã được trả lại.",
          detailBlock(p), "Nếu vẫn muốn thi, bạn có thể đăng ký lại khi ca còn chỗ.",
        ], { href: `${ctx.appUrl}/lich-thi`, label: "Xem lịch thi" }),
        text: textOf([`Chào ${p.full_name || "bạn"},`, "Đăng ký đã hết thời gian giữ chỗ.", plainDetail]),
      };
    case "rejected":
    case "cancelled_by_admin":
    case "session_cancelled": {
      const title =
        template === "rejected" ? "Thanh toán chưa được chấp nhận"
          : template === "session_cancelled" ? "Ca thi đã bị hủy" : "Đăng ký đã bị hủy";
      return {
        subject: `[MOS] ${title} – mã ${p.code}`,
        html: layout(ctx, title, [
          hello, detailBlock(p), `Lý do: <b>${esc(p.reason || "không ghi")}</b>`,
          "Nếu đã chuyển khoản, CLB sẽ liên hệ để hoàn tiền. Cần hỗ trợ, vui lòng liên hệ CLB.",
        ], { href: myUrl, label: "Xem chi tiết" }),
        text: textOf([`Chào ${p.full_name || "bạn"},`, title, plainDetail, `Lý do: ${p.reason ?? ""}`]),
      };
    }
    case "moved":
      return {
        subject: `[MOS] Ca thi của bạn đã được chuyển – mã ${p.code}`,
        html: layout(ctx, "Ca thi đã được chuyển", [
          hello, "Theo yêu cầu đã trao đổi với CLB, đăng ký của bạn đã chuyển sang ca thi mới:", detailBlock(p),
        ], { href: myUrl, label: "Tải phiếu dự thi mới" }),
        text: textOf([`Chào ${p.full_name || "bạn"},`, "Ca thi đã được chuyển.", plainDetail, myUrl]),
      };
    case "reminder":
      return {
        subject: `[MOS] Nhắc lịch thi ngày mai – mã ${p.code}`,
        html: layout(ctx, "Nhắc lịch thi ngày mai", [
          hello, detailBlock(p),
          "Mang theo <b>bản gốc CCCD/hộ chiếu</b> và phiếu dự thi, có mặt trước 30 phút, trang phục lịch sự. Chúc bạn thi tốt!",
        ], { href: myUrl, label: "Mở phiếu dự thi" }),
        text: textOf([`Chào ${p.full_name || "bạn"},`, "Nhắc lịch thi ngày mai.", plainDetail, myUrl]),
      };
    default:
      throw new Error(`Unknown email template: ${template}`);
  }
}
