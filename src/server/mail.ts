import "server-only";
import { after } from "next/server";
import { accountMail, type AccountChange, type Mail } from "@/domain/mail";
import { createMailer } from "@/lib/mailer";
import { report } from "./action";
import { env } from "./env";
import type { Session } from "./session";

let mailer: ReturnType<typeof createMailer> | undefined;

/** Email is optional. Without a mail server, links are passed on by hand. */
export const mailIsOn = (): boolean => Boolean(env().SMTP_HOST);

/** False when the mail server did not take the message. */
export async function sendMail(to: string, mail: Mail): Promise<boolean> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM } = env();
  if (!SMTP_HOST || !MAIL_FROM) return false;
  try {
    mailer ??= createMailer({ host: SMTP_HOST, port: SMTP_PORT ?? 587, user: SMTP_USER, password: SMTP_PASSWORD, from: MAIL_FROM });
    await mailer(to, mail);
    return true;
  } catch (error) {
    report("mail", error);
    return false;
  }
}

/** Tells the owner of an account about a change to it, once the answer is on its way. */
export function tellOwner(owner: Pick<Session, "email" | "language">, change: AccountChange): void {
  if (!mailIsOn()) return;
  const mail = accountMail(owner.language, change, new Date().toISOString());
  after(() => sendMail(owner.email, mail));
}
