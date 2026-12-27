import { createI18n } from "@/i18n";
import type { Language, Role } from "./options";

/**
 * The messages this application can send. None of them names a participant or
 * holds a result, because email is not a safe place for either.
 */
export interface Mail {
  subject: string;
  text: string;
}

const paragraphs = (...parts: string[]): string => parts.join("\n\n");

/** In both languages, because nobody knows yet which one the person prefers. The usual one of the organisation comes first. */
export function invitationMail(input: { organisation: string; language: Language; role: Role; inviter: string; link: string }): Mail {
  const { organisation, inviter, link } = input;
  const languages: Language[] = input.language === "ms" ? ["ms", "en"] : ["en", "ms"];
  const parts = languages.map((language) => {
    const { t } = createI18n(language);
    const role = t(`options.role.${input.role}`);
    return paragraphs(t("mail.greeting"), t("mail.invitation", { inviter, organisation, role }), link, t("mail.invitationEnds"), t("mail.ignore"), t("mail.automatic"));
  });
  return { subject: createI18n(languages[0]!).t("mail.invitationSubject", { organisation }), text: parts.join("\n\n* * *\n\n") };
}

export function passwordMail(language: Language, link: string): Mail {
  const { t } = createI18n(language);
  return { subject: t("mail.passwordSubject"), text: paragraphs(t("mail.greeting"), t("mail.password"), link, t("mail.passwordEnds"), t("mail.automatic")) };
}

export type AccountChange = { what: "password" } | { what: "deviceAdded" | "deviceRemoved"; device: string };

/** So that a stolen account is noticed. */
export function accountMail(language: Language, change: AccountChange, at: string): Mail {
  const { t, dateTime } = createI18n(language);
  const time = dateTime(at);
  const text = change.what === "password" ? t("mail.passwordChanged", { time }) : t(`mail.${change.what}`, { name: change.device, time });
  return { subject: t("mail.changeSubject"), text: paragraphs(t("mail.greeting"), text, t("mail.notYou"), t("mail.automatic")) };
}
