"use client";

import { useI18n } from "@/components/i18n-provider";
import { MessageScreen } from "@/components/message-screen";

export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  return (
    <MessageScreen title={t("errors.pageTitle")} body={t("errors.pageBody")}>
      <button type="button" className="btn btn-primary" onClick={retry}>
        {t("errors.retry")}
      </button>
    </MessageScreen>
  );
}
