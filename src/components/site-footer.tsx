import { getSettings } from "@/lib/queries/settings";

export async function SiteFooter() {
  const { club } = await getSettings();
  return (
    <footer className="mt-10 border-t border-line bg-white">
      <div className="mx-auto grid max-w-6xl gap-2 px-4 py-6 text-sm text-ink-2 sm:grid-cols-2">
        <div>
          <p className="font-semibold text-ink">{club.name}</p>
          {club.address && <p>{club.address}</p>}
        </div>
        <div className="sm:text-right">
          {club.email && (
            <p>
              Email: <a className="text-bk-red hover:underline" href={`mailto:${club.email}`}>{club.email}</a>
            </p>
          )}
          {club.phone && <p>Điện thoại: {club.phone}</p>}
          {club.facebook && (
            <p>
              <a className="text-bk-red hover:underline" href={club.facebook} target="_blank" rel="noreferrer">
                Fanpage CLB
              </a>
            </p>
          )}
        </div>
      </div>
    </footer>
  );
}
