import { getI18n } from "@/server/i18n";
import { href } from "@/server/programme";
import { ButtonLink } from "./ui";

const PAGE_SIZE = 50;

/** The page that an address asks for. Whatever is not a sensible number means the first one. */
export const pageNumber = (asked: string | undefined): number => (asked && /^[1-9]\d{0,5}$/.test(asked) ? Number(asked) : 1);

export function pageOf<Row>(rows: Row[], requested: string | undefined): { rows: Row[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pages, pageNumber(requested));
  return { rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), page, pages };
}

/** `name` is the word in the address. A page with two lists needs one for each. */
export async function Pager({ path, params, name = "page", page, pages }: { path: string; params: Record<string, string | undefined>; name?: string; page: number; pages: number }) {
  const { t } = await getI18n();
  if (pages < 2) return null;
  const to = (n: number) => href(path, { ...params, [name]: n > 1 ? String(n) : undefined });
  return (
    <nav aria-label={t("common.page", { page, pages })} className="no-print flex flex-wrap items-center justify-center gap-3 border-t border-line p-4">
      {page > 1 && <ButtonLink href={to(page - 1)}>{t("common.previous")}</ButtonLink>}
      <span className="font-semibold">{t("common.page", { page, pages })}</span>
      {page < pages && <ButtonLink href={to(page + 1)}>{t("common.next")}</ButtonLink>}
    </nav>
  );
}
