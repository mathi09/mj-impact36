import type { Metadata } from "next";
import { NewPasswordForm } from "@/components/password-forms";
import { PublicFrame } from "@/components/public-frame";
import { ButtonLink } from "@/components/ui";
import { getI18n } from "@/server/i18n";
import { mailIsOn } from "@/server/mail";
import { passwordLinkIsOpen } from "@/server/passwords";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("auth.resetTitle"), referrer: "no-referrer" });

/** Opening the page does not use up the link, because some mail programs open links by themselves. */
export default async function ResetPage({ params }: PageProps<"/reset/[token]">) {
  const { token } = await params;
  const [{ t }, open] = await Promise.all([getI18n(), passwordLinkIsOpen(token)]);
  if (!open) {
    const mail = mailIsOn();
    return (
      <PublicFrame>
        <h1 className="text-2xl font-bold">{t("auth.resetClosedTitle")}</h1>
        <p className="mt-2 mb-6 text-muted">{t("auth.resetClosed")}</p>
        <ButtonLink href={mail ? "/forgot" : "/sign-in"} tone="primary">
          {t(mail ? "auth.resetAgain" : "auth.backToSignIn")}
        </ButtonLink>
      </PublicFrame>
    );
  }
  return (
    <PublicFrame>
      <h1 className="text-2xl font-bold">{t("auth.resetTitle")}</h1>
      <p className="mt-1 mb-6 text-muted">{t("auth.resetLead")}</p>
      <NewPasswordForm token={token} />
    </PublicFrame>
  );
}
