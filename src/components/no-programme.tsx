import { Plus } from "lucide-react";
import { getI18n } from "@/server/i18n";
import { requireStaff } from "@/server/session";
import { ButtonLink, EmptyState } from "./ui";

/** For every page that needs a programme when this person has none. Only an organisation administrator can create one. */
export async function NoProgramme() {
  const [{ role }, { t }] = await Promise.all([requireStaff(), getI18n()]);
  const canCreate = role === "org_admin";
  return (
    <div className="card">
      <EmptyState
        title={t("programmes.none")}
        body={t(canCreate ? "programmes.noneAdmin" : "programmes.noneStaff")}
        action={
          canCreate && (
            <ButtonLink href="/programmes/new" tone="primary" icon={Plus}>
              {t("programmes.new")}
            </ButtonLink>
          )
        }
      />
    </div>
  );
}
