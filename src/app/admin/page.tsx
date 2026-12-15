import Link from "next/link";
import { Suspense } from "react";
import { Badge, Card, EmptyState, PageHeader, Skeleton, Stat, TableWrap } from "@/components/ui";
import { SeatMeter } from "@/components/session-list";
import { hasRole, requireRole } from "@/lib/auth";
import { SESSION_STATUS, fmtMoney, fmtSessionTime } from "@/lib/format";
import { adminSessions, dashboardStats } from "@/lib/queries/admin";

async function Dashboard() {
  const v = await requireRole("staff");
  const [stats, sessions] = await Promise.all([dashboardStats(v.claims), adminSessions(v.claims, "upcoming")]);
  const admin = hasRole(v.profile, "admin");
  const upcoming = sessions.filter((s) => s.status !== "cancelled").slice(0, 12);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Đã xác nhận (đợt hiện tại)" value={stats.confirmed} tone="ok" />
        <Stat
          label="Chờ duyệt thanh toán"
          value={admin ? <Link href="/admin/thanh-toan" className="hover:underline">{stats.reviewing}</Link> : stats.reviewing}
          tone={stats.reviewing ? "warn" : undefined}
        />
        <Stat label="Đang giữ chỗ" value={stats.held} hint={`${stats.last24h} đăng ký mới trong 24 giờ`} />
        <Stat
          label="Đã thu"
          value={<span className="text-xl">{fmtMoney(stats.paid - stats.refunded)}</span>}
          hint={stats.unmatched ? `${stats.unmatched} giao dịch chưa khớp` : stats.waiting ? `${stats.waiting} người đang chờ` : undefined}
          tone={stats.unmatched ? "danger" : undefined}
        />
      </div>

      <Card title="Ca thi sắp tới" actions={admin && <Link href="/admin/ca-thi" className="text-sm font-semibold text-bk-red">Quản lý slot →</Link>}>
        {upcoming.length === 0 ? (
          <EmptyState title="Chưa có ca thi nào" />
        ) : (
          <TableWrap>
            <table className="bk-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Phòng</th>
                  <th>Lấp đầy</th>
                  <th className="num">Xác nhận</th>
                  <th className="num">Chờ duyệt</th>
                  <th className="num">Giữ chỗ</th>
                  <th className="num">Hàng chờ</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">
                      {admin ? <Link className="font-medium hover:text-bk-red" href={`/admin/ca-thi/${s.id}`}>{fmtSessionTime(s.starts_at, s.ends_at)}</Link> : fmtSessionTime(s.starts_at, s.ends_at)}
                    </td>
                    <td>{s.venue_name}</td>
                    <td><SeatMeter capacity={s.capacity} taken={s.seats_taken} /></td>
                    <td className="num">{s.confirmed}</td>
                    <td className="num">{s.reviewing}</td>
                    <td className="num">{s.held}</td>
                    <td className="num">{s.waiting}</td>
                    <td><Badge tone={SESSION_STATUS[s.status].tone}>{SESSION_STATUS[s.status].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}

export default function AdminHome() {
  return (
    <>
      <PageHeader title="Tổng quan" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Dashboard />
      </Suspense>
    </>
  );
}
