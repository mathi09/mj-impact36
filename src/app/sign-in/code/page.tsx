import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/preferences";
import { PublicFrame } from "@/components/public-frame";
import { CodeForm } from "@/components/two-step-forms";
import { getI18n } from "@/server/i18n";
import { getSignIn } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("twoStep.codeTitle") });

export default async function CodePage() {
  const signIn = await getSignIn();
  if (signIn.state !== "code") redirect(signIn.state === "none" ? "/sign-in" : "/");
  const { t } = await getI18n();
  return (
    <PublicFrame>
      <h1 className="text-2xl font-bold">{t("twoStep.codeTitle")}</h1>
      <p className="mt-1 mb-6 text-muted">{t("twoStep.codeLead")}</p>
      <CodeForm />
      <div className="mt-8 border-t border-line pt-4 text-sm text-muted">
        <p className="font-semibold text-navy">{t("twoStep.lostTitle")}</p>
        <p className="mt-1 mb-4">{t("twoStep.lost")}</p>
        <SignOutButton />
      </div>
    </PublicFrame>
  );
}
