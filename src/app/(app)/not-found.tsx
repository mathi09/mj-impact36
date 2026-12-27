import { MessageScreen } from "@/components/message-screen";
import { ButtonLink } from "@/components/ui";
import { getI18n } from "@/server/i18n";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <MessageScreen title={t("errors.notFoundTitle")} body={t("errors.notFoundBody")}>
      <ButtonLink href="/" tone="primary">
        {t("errors.goHome")}
      </ButtonLink>
    </MessageScreen>
  );
}
