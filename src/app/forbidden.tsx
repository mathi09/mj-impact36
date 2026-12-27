import { MessageScreen } from "@/components/message-screen";
import { ButtonLink } from "@/components/ui";
import { getI18n } from "@/server/i18n";

export default async function Forbidden() {
  const { t } = await getI18n();
  return (
    <MessageScreen title={t("errors.forbiddenTitle")} body={t("errors.forbiddenBody")}>
      <ButtonLink href="/" tone="primary">
        {t("errors.goHome")}
      </ButtonLink>
    </MessageScreen>
  );
}
