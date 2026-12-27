/**
 * npm run mail:catch
 *
 * For trying out email on this computer. It takes every message, delivers none
 * and shows them here and on a page. Put the settings it prints into .env.local
 * and start the application again.
 */
import { startMailCatcher } from "./lib/mail-catcher";
import "./lib/plain-errors";

const [smtpPort, webPort] = [Number(process.env.CATCH_SMTP_PORT || 1025), Number(process.env.CATCH_WEB_PORT || 8025)];
await startMailCatcher({ smtpPort, webPort, onMail: (mail) => console.log(`\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`) });
console.log(`Messages are kept until you stop this command with Ctrl+C. They are shown here and at http://127.0.0.1:${webPort}

Settings for .env.local:
SMTP_HOST=127.0.0.1
SMTP_PORT=${smtpPort}
MAIL_FROM=no-reply@impact360.example`);
