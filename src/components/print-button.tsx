"use client";

import { Printer } from "lucide-react";
import { useReady } from "./form";
import { useI18n } from "./i18n-provider";

export function PrintButton() {
  const { t } = useI18n();
  const ready = useReady();
  return (
    <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => window.print()}>
      <Printer aria-hidden className="size-4" />
      {t("common.print")}
    </button>
  );
}
