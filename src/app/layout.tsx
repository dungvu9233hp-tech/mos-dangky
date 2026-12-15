import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Đăng ký thi MOS – ĐHBK Hà Nội", template: "%s · Đăng ký thi MOS" },
  description: "Cổng đăng ký thi chứng chỉ Microsoft Office Specialist (MOS) dành cho sinh viên Đại học Bách khoa Hà Nội.",
};

export const viewport: Viewport = { themeColor: "#b3122a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
