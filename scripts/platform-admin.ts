/**
 * npm run platform:admin -- person@example.org "Full Name"
 *
 * Creates the first platform administrator of a new installation. The password
 * is read from PLATFORM_ADMIN_PASSWORD or typed at the prompt, never taken from
 * the command line, where other programs could read it.
 */
import { createInterface } from "node:readline/promises";
import { createPlatformAdmin } from "./lib/local";
import "./lib/plain-errors";

const [email, fullName] = process.argv.slice(2);
if (!email?.includes("@") || !fullName) {
  console.error('Use: npm run platform:admin -- person@example.org "Full Name"');
  process.exit(1);
}
let password = process.env.PLATFORM_ADMIN_PASSWORD ?? "";
if (!password) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  password = await prompt.question("Password (10 characters or more, with letters and digits): ");
  prompt.close();
}
if (password.length < 10 || !/[a-z]/i.test(password) || !/\d/.test(password)) {
  console.error("The password needs 10 characters or more, with letters and digits.");
  process.exit(1);
}
await createPlatformAdmin({ email, fullName }, password);
console.log(`Created platform administrator ${email}. Sign in and create the first organisation.`);
