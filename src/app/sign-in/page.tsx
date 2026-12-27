import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { PublicFrame } from "@/components/public-frame";
import { SignInForm } from "@/components/sign-in-form";
import { getI18n } from "@/server/i18n";
import { mailIsOn } from "@/server/mail";
import { getSignIn } from "@/server/session";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("auth.signInTitle") });

export default async function SignInPage() {
  if ((await getSignIn()).state !== "none") redirect("/");
  const { t } = await getI18n();
  return (
    <PublicFrame>
      <h1 className="text-2xl font-bold">{t("auth.signInTitle")}</h1>
      <p className="mt-1 mb-6 text-muted">{t("auth.lead")}</p>
      <SignInForm />
      {mailIsOn() ? (
        <p className="mt-6">
          <AppLink href="/forgot" className="link">
            {t("auth.forgot")}
          </AppLink>
        </p>
      ) : (
        <p className="mt-6 text-sm text-muted">{t("auth.help")}</p>
      )}
    </PublicFrame>
  );
}
