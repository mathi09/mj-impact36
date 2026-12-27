/**
 * npm run mail:test -- person@example.org
 *
 * Sends one short message with the mail settings of this installation, so that
 * a wrong setting shows here and not when somebody waits for an invitation.
 */
import { createMailer } from "../src/lib/mailer";
import { setting } from "./lib/local";
import { command } from "./lib/plain-errors";
import { onServer } from "./lib/postgres";

const [to] = process.argv.slice(2);
if (!to?.includes("@")) {
  console.error(`Use: ${command("mail:test", "mail-test", "person@example.org")}`);
  process.exit(1);
}
if (!process.env.SMTP_HOST) throw new Error(`SMTP_HOST is not set, so this installation sends no email. ${onServer() ? "Fill in the mail settings in deploy/.env first." : "See .env.example."}`);
const host = setting("SMTP_HOST");
const send = createMailer({
  host,
  port: Number(process.env.SMTP_PORT || 587),
  user: process.env.SMTP_USER || undefined,
  password: process.env.SMTP_PASSWORD || undefined,
  from: setting("MAIL_FROM"),
});
try {
  await send(to, { subject: "Test from MJ Impact360", text: "If you can read this message, MJ Impact360 can send email.\n\nJika anda dapat membaca mesej ini, MJ Impact360 boleh menghantar e-mel." });
  console.log(`${host} accepted a message for ${to}. Check that it arrives, and not among the unwanted mail.`);
} catch (error) {
  const { code, message } = error as { code?: string; message: string };
  throw new Error(`${host} did not take the message${code ? ` (${code})` : ""}: ${message}`);
}
