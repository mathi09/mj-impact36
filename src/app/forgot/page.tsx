import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { ForgotForm } from "@/components/password-forms";
import { PublicFrame } from "@/components/public-frame";
import { getI18n } from "@/server/i18n";
import { mailIsOn } from "@/server/mail";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("auth.forgot") });

export default async function ForgotPage() {
  // Without a mail server there is nothing to send, and the sign-in page says who can help.
  if (!mailIsOn()) redirect("/sign-in");
  const { t } = await getI18n();
  return (
    <PublicFrame>
      <h1 className="text-2xl font-bold">{t("auth.forgot")}</h1>
      <p className="mt-1 mb-6 text-muted">{t("auth.forgotLead")}</p>
      <ForgotForm />
      <p className="mt-6">
        <AppLink href="/sign-in" className="link">
          {t("auth.backToSignIn")}
        </AppLink>
      </p>
    </PublicFrame>
  );
}
