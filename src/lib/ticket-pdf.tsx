import "server-only";
import path from "node:path";
import QRCode from "qrcode";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { fmtDate, fmtMoney, fmtSessionTime } from "./format";

const FONT_DIR = path.join(process.cwd(), "src/assets/fonts");
let fontsReady = false;
function ensureFonts() {
  if (fontsReady) return;
  Font.register({
    family: "BeVietnamPro",
    fonts: [
      { src: path.join(FONT_DIR, "BeVietnamPro_400Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "BeVietnamPro_600SemiBold.ttf"), fontWeight: 600 },
      { src: path.join(FONT_DIR, "BeVietnamPro_700Bold.ttf"), fontWeight: 700 },
    ],
  });
  Font.registerHyphenationCallback((w) => [w]);
  fontsReady = true;
}

export interface TicketData {
  clubName: string;
  code: string;
  token: string;
  fullName: string;
  dob: string | null;
  gender: string | null;
  idType: string;
  idNumber: string;
  studentCode: string | null;
  subject: string;
  startsAt: Date | string;
  endsAt: Date | string;
  venue: string;
  fee: number;
}

const RED = "#B3122A";
const s = StyleSheet.create({
  page: { fontFamily: "BeVietnamPro", fontSize: 10.5, color: "#1F2328", padding: 0 },
  band: { backgroundColor: RED, color: "#fff", paddingVertical: 14, paddingHorizontal: 36 },
  bandSmall: { fontSize: 9, opacity: 0.9 },
  bandTitle: { fontSize: 16, fontWeight: 700, marginTop: 2 },
  body: { paddingHorizontal: 36, paddingTop: 18 },
  row: { flexDirection: "row" },
  left: { flex: 1, paddingRight: 18 },
  label: { color: "#57606A", fontSize: 9, marginBottom: 2 },
  value: { fontSize: 11.5, fontWeight: 600, marginBottom: 8 },
  codeBox: { borderWidth: 1, borderColor: "#D0D7DE", borderRadius: 6, padding: 10, alignItems: "center", width: 170 },
  code: { fontSize: 20, fontWeight: 700, letterSpacing: 3, color: RED, marginTop: 4 },
  section: { marginTop: 4, borderTopWidth: 1, borderTopColor: "#E3E5E8", paddingTop: 8 },
  h: { fontSize: 10.5, fontWeight: 700, marginBottom: 3 },
  li: { fontSize: 9.5, marginBottom: 1, lineHeight: 1.35 },
  foot: { fontSize: 8.5, color: "#57606A", marginTop: 6 },
});

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <Text style={s.value}>{value || "—"}</Text>
    </View>
  );
}

export async function renderTicketPdf(d: TicketData): Promise<Buffer> {
  ensureFonts();
  const qr = await QRCode.toDataURL(d.token, { margin: 1, width: 300, errorCorrectionLevel: "M" });
  const doc = (
    <Document title={`Phiếu dự thi MOS ${d.code}`} author={d.clubName}>
      <Page size="A5" orientation="landscape" style={s.page}>
        <View style={s.band}>
          <Text style={s.bandSmall}>{d.clubName.toUpperCase()} · ĐẠI HỌC BÁCH KHOA HÀ NỘI</Text>
          <Text style={s.bandTitle}>PHIẾU DỰ THI MICROSOFT OFFICE SPECIALIST</Text>
        </View>
        <View style={s.body}>
          <View style={s.row}>
            <View style={s.left}>
              <Field label="Họ và tên" value={d.fullName} />
              <View style={s.row}>
                <View style={{ flex: 1 }}><Field label="Ngày sinh" value={fmtDate(d.dob)} /></View>
                <View style={{ flex: 1 }}>
                  <Field label={d.idType === "passport" ? "Số hộ chiếu" : "Số CCCD"} value={d.idNumber} />
                </View>
                <View style={{ flex: 1 }}><Field label="MSSV" value={d.studentCode ?? ""} /></View>
              </View>
              <Field label="Môn thi" value={d.subject} />
              <Field label="Thời gian" value={fmtSessionTime(d.startsAt, d.endsAt)} />
              <View style={s.row}>
                <View style={{ flex: 2 }}><Field label="Địa điểm" value={d.venue} /></View>
                <View style={{ flex: 1 }}><Field label="Lệ phí đã nộp" value={fmtMoney(d.fee)} /></View>
              </View>
            </View>
            <View style={s.codeBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={qr} style={{ width: 130, height: 130 }} />
              <Text style={{ ...s.label, marginTop: 6 }}>Mã đăng ký</Text>
              <Text style={s.code}>{d.code}</Text>
            </View>
          </View>
          <View style={s.section}>
            <Text style={s.h}>Lưu ý</Text>
            <Text style={s.li}>• Mang theo bản gốc CCCD/hộ chiếu còn hạn; họ tên, ngày sinh, số giấy tờ phải khớp phiếu này.</Text>
            <Text style={s.li}>• Có mặt tại phòng thi trước giờ thi 30 phút; trang phục lịch sự.</Text>
            <Text style={s.li}>• Danh sách đã gửi IIG Việt Nam; mọi thay đổi sau khi chốt danh sách thực hiện theo quy định của IIG.</Text>
            <Text style={s.foot}>Xuất trình mã QR cho cán bộ CLB khi vào phòng thi để điểm danh.</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
