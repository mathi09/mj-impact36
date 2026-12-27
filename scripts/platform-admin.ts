/**
 * npm run platform:admin -- person@example.org "Full Name"
 *
 * Creates the first platform administrator of a new installation. The password
 * is read from PLATFORM_ADMIN_PASSWORD or typed at the prompt, never taken from
 * the command line, where other programs could read it.
 */
import { askPassword } from "./lib/ask";
import { createPlatformAdmin } from "./lib/local";
import { command } from "./lib/plain-errors";

const [email, fullName] = process.argv.slice(2);
if (!email?.includes("@") || !fullName) {
  console.error(`Use: ${command("platform:admin", "admin", 'person@example.org "Full Name"')}`);
  process.exit(1);
}
await createPlatformAdmin({ email, fullName }, await askPassword("PLATFORM_ADMIN_PASSWORD", "Password"));
console.log(`Created platform administrator ${email}. Sign in and create the first organisation.`);
