import type { ReactNode } from "react";
import { getI18n } from "@/server/i18n";
import { Brand } from "./brand";
import { LanguageSwitch } from "./preferences";

/** Frame for the pages people see before they are signed in. */
export async function PublicFrame({ children }: { children: ReactNode }) {
  const { t } = await getI18n();
  return (
    <div className="flex min-h-dvh flex-col bg-navy lg:grid lg:grid-cols-[minmax(20rem,2fr)_3fr]">
      <div className="on-navy flex flex-wrap items-center justify-between gap-4 p-5 lg:flex-col lg:items-start lg:p-10">
        <Brand subtitle={t("app.subtitle")} />
        <LanguageSwitch tone="navy" />
      </div>
      <main id="main" className="flex grow items-start justify-center rounded-t-2xl bg-white px-5 py-8 sm:px-10 lg:items-center lg:rounded-none">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
