import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="text-sm font-semibold text-bk-red">404</p>
      <h1 className="mt-2 text-2xl font-bold">Không tìm thấy trang</h1>
      <Link href="/" className="mt-6 inline-block font-semibold text-bk-red underline">Về trang chủ</Link>
    </main>
  );
}
