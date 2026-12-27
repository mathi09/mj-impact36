/**
 * npm run user:two-step -- person@example.org
 *
 * For somebody who lost the phone they sign in with: switches off two-step
 * sign-in and ends every open session. Check who is asking before you use it,
 * in person or by calling a number you already have. The person then signs in
 * with the password alone and can set up a new phone.
 */
import { attemptKey } from "../src/lib/tokens";
import { confirmed } from "./lib/confirm";
import { setting, withDatabase } from "./lib/local";
import { command } from "./lib/plain-errors";

const [email] = process.argv.slice(2);
if (!email?.includes("@")) {
  console.error(`Use: ${command("user:two-step", "two-step-off", "person@example.org")}`);
  process.exit(1);
}
await withDatabase(async (client) => {
  const { rows } = await client.query<{ id: string; devices: string[] | null }>(
    `select u.id, array_agg(f.friendly_name order by f.created_at) filter (where f.status = 'verified') as devices
     from auth.users u left join auth.mfa_factors f on f.user_id = u.id where lower(u.email) = lower($1) group by u.id`,
    [email],
  );
  const [person] = rows;
  if (!person) {
    console.error("There is no account with that address.");
    process.exitCode = 1;
    return;
  }
  if (!person.devices?.length) {
    console.log(`${email} does not use two-step sign-in. Nothing was changed.`);
    return;
  }
  console.log(`This removes ${person.devices.map((name) => `"${name}"`).join(", ")} from ${email} and signs the person out everywhere.`);
  if (!(await confirmed("remove"))) return;
  await client.query("begin");
  await client.query("delete from auth.mfa_factors where user_id = $1", [person.id]);
  await client.query("delete from auth.sessions where user_id = $1", [person.id]);
  await client.query("delete from app.sign_in_attempts where kind = 'code' and key_hash = $1", [attemptKey("code", person.id, setting("SUPABASE_SECRET_KEY"))]);
  await client.query("commit");
  console.log(`Two-step sign-in is off for ${email}. The password alone is enough until a new phone is set up.`);
});
