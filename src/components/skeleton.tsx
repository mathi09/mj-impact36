import { getI18n } from "@/server/i18n";

/** Shown while a list is being read. The words are for people who use a screen reader. */
export async function PageSkeleton({ rows = 6 }: { rows?: number }) {
  const { t } = await getI18n();
  return (
    <div role="status">
      <span className="sr-only">{t("common.loading")}</span>
      <div aria-hidden>
        <div className="shimmer mb-3 h-9 w-64 max-w-full rounded" />
        <div className="shimmer mb-6 h-5 w-96 max-w-full rounded" />
        <div className="card divide-y divide-line">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex gap-4 p-4">
              <div className="shimmer h-5 w-1/3 rounded" />
              <div className="shimmer h-5 w-1/4 rounded" />
              <div className="shimmer h-5 w-1/5 rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
