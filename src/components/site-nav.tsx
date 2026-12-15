import Link from "next/link";
import { getViewer, hasRole } from "@/lib/auth";
import { NavLinks } from "./nav-links";

export async function HeaderUser() {
  const v = await getViewer();
  if (!v) {
    return (
      <Link
        href="/dang-nhap"
        className="shrink-0 rounded-[var(--radius-bk)] border border-white/70 px-3 py-1.5 text-sm font-semibold hover:bg-white/10"
      >
        Đăng nhập
      </Link>
    );
  }
  const name = v.profile.full_name || v.profile.email.split("@")[0];
  return (
    <div className="flex shrink-0 items-center gap-3 text-sm">
      <span className="hidden max-w-48 truncate sm:block" title={v.profile.email}>
        {name}
      </span>
      <form action="/auth/dang-xuat" method="post">
        <button className="rounded-[var(--radius-bk)] border border-white/70 px-3 py-1.5 font-semibold hover:bg-white/10">
          Đăng xuất
        </button>
      </form>
    </div>
  );
}

export async function MainNav() {
  const v = await getViewer();
  const items = [
    { href: "/", label: "Trang chủ" },
    { href: "/lich-thi", label: "Lịch thi" },
    { href: "/dang-ky-cua-toi", label: "Đăng ký của tôi" },
    { href: "/ho-so", label: "Hồ sơ" },
    { href: "/huong-dan", label: "Hướng dẫn" },
  ];
  if (v && hasRole(v.profile, "staff")) items.push({ href: "/admin", label: "Quản trị" });
  return (
    <nav className="border-b border-line bg-white" aria-label="Điều hướng chính">
      <NavLinks items={items} />
    </nav>
  );
}
