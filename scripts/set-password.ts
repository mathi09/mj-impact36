/**
 * npm run user:password -- person@example.org
 *
 * For somebody who cannot sign in, when no link can be sent by email: sets a
 * new password and signs the person out everywhere. Check who is asking before
 * you use it.
 */
import { maybe } from "../src/data/client";
import { attemptKey } from "../src/lib/tokens";
import { askPassword } from "./lib/ask";
import { privileged, setting, withDatabase } from "./lib/local";
import { command } from "./lib/plain-errors";

const [email] = process.argv.slice(2);
if (!email?.includes("@")) {
  console.error(`Use: ${command("user:password", "password", "person@example.org")}`);
  process.exit(1);
}
const password = await askPassword("NEW_PASSWORD", "New password");
const db = privileged();
const { admin } = db.auth;
for (let page = 1; ; page += 1) {
  const { data, error } = await admin.listUsers({ page, perPage: 200 });
  if (error) throw new Error(`Could not list accounts: ${error.code ?? error.message}`);
  const user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (user) {
    const result = await admin.updateUserById(user.id, { password });
    if (result.error) throw new Error(`Could not change the password: ${result.error.code ?? result.error.message}`);
    maybe(await db.rpc("log_new_password", { p_user: user.id, p_by_person: false }));
    // Earlier wrong passwords no longer count.
    const key = attemptKey("password", email.toLowerCase(), setting("SUPABASE_SECRET_KEY"));
    await withDatabase((client) => client.query("delete from app.sign_in_attempts where kind = 'password' and key_hash = $1", [key]));
    console.log(`New password set for ${email}.`);
    break;
  }
  if (data.users.length < 200) {
    console.error("There is no account with that address.");
    process.exitCode = 1;
    break;
  }
}
