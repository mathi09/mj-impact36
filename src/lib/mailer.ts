import { createTransport } from "nodemailer";
import type { Mail } from "@/domain/mail";

export interface MailSettings {
  host: string;
  port: number;
  user?: string;
  password?: string;
  /** The address messages come from. */
  from: string;
  /** Always, except to a mail catcher on this computer. */
  mustEncrypt?: boolean;
}

const THIS_COMPUTER = new Set(["localhost", "127.0.0.1", "::1"]);

/** Sends plain text, over an encrypted connection to the mail server. */
export function createMailer({ host, port, user, password, from, mustEncrypt = !THIS_COMPUTER.has(host) }: MailSettings): (to: string, mail: Mail) => Promise<void> {
  const encryptedFromTheStart = port === 465;
  const transport = createTransport({
    host,
    port,
    secure: encryptedFromTheStart,
    requireTLS: !encryptedFromTheStart && mustEncrypt,
    tls: { minVersion: "TLSv1.2" },
    auth: user ? { user, pass: password ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async (to, { subject, text }) => {
    await transport.sendMail({
      from: { name: "MJ Impact360", address: from },
      to: { name: "", address: to },
      subject,
      text,
      // Keeps out-of-office answers away.
      headers: { "Auto-Submitted": "auto-generated" },
    });
  };
}
