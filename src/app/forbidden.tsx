import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="text-sm font-semibold text-bk-red">403</p>
      <h1 className="mt-2 text-2xl font-bold">Bạn không có quyền truy cập trang này</h1>
      <p className="mt-2 text-ink-2">Trang dành cho ban tổ chức. Nếu cần quyền, hãy liên hệ chủ nhiệm CLB.</p>
      <Link href="/" className="mt-6 inline-block font-semibold text-bk-red underline">Về trang chủ</Link>
    </main>
  );
}
