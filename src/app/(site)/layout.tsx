import Link from "next/link";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand";
import { HeaderUser, MainNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { getSettings } from "@/lib/queries/settings";

async function ClubName() {
  const s = await getSettings();
  return <>{s.club.name}</>;
}

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-bk-red text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <BrandMark className="h-10 w-10 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-medium tracking-wide text-white/85 uppercase">
                Đại học Bách khoa Hà Nội ·{" "}
                <Suspense fallback="CLB">
                  <ClubName />
                </Suspense>
              </span>
              <span className="block truncate text-base font-bold sm:text-lg">Đăng ký thi MOS</span>
            </span>
          </Link>
          <Suspense fallback={<span className="h-8 w-24" />}>
            <HeaderUser />
          </Suspense>
        </div>
      </header>
      <Suspense fallback={<nav className="h-12 border-b border-line bg-white" />}>
        <MainNav />
      </Suspense>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">{children}</main>
      <Suspense fallback={null}>
        <SiteFooter />
      </Suspense>
    </div>
  );
}
