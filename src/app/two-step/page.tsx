import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppLink } from "@/components/app-link";
import { SignOutButton } from "@/components/preferences";
import { PublicFrame } from "@/components/public-frame";
import { SetUpTwoStep } from "@/components/two-step-forms";
import { Notice } from "@/components/ui";
import { getI18n } from "@/server/i18n";
import { getSignIn, mustSetUpTwoStep } from "@/server/session";
import { closedNames } from "@/server/two-step";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getI18n()).t("twoStep.setUp") });

/** Outside the frame of the application, because it may be the only page that is open to this person. */
export default async function TwoStepPage() {
  const signIn = await getSignIn();
  if (signIn.state !== "ready") redirect(signIn.state === "none" ? "/sign-in" : "/sign-in/code");
  const { session } = signIn;
  const i18n = await getI18n();
  const { t } = i18n;
  const must = mustSetUpTwoStep(session);
  return (
    <PublicFrame>
      <h1 className="text-2xl font-bold">{t(session.devices.length ? "twoStep.add" : "twoStep.setUp")}</h1>
      <p className="mt-1 mb-6 text-muted">{t("twoStep.lead")}</p>
      {must && (
        <div className="mb-6">
          <Notice tone="warn">{t("twoStep.waiting", { names: closedNames(session, i18n) })}</Notice>
        </div>
      )}
      <SetUpTwoStep suggestedName={session.devices.length ? "" : t("twoStep.deviceNameExample")} />
      <div className="mt-8 border-t border-line pt-4">
        {must && !session.active && !session.isPlatformAdmin ? (
          <SignOutButton />
        ) : (
          <AppLink href="/account" className="link">
            {t("twoStep.back")}
          </AppLink>
        )}
      </div>
    </PublicFrame>
  );
}
