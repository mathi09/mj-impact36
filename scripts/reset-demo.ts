/**
 * npm run demo:reset, and on a server ./impact360.sh demo
 *
 * Empties a database that holds nothing but invented data, and adds the
 * demonstration with fresh dates.
 */
import { demoPassword, seedDemo } from "./demo/seed";
import { confirmed } from "./lib/confirm";
import { assertDisposable, withDatabase } from "./lib/local";
import { assertUpToDate } from "./lib/migrations";
import "./lib/plain-errors";
import { onServer } from "./lib/postgres";

assertDisposable();
assertUpToDate();
const { organisations, accounts } = await withDatabase(async (client) => ({
  organisations: (await client.query<{ name: string; is_synthetic: boolean }>("select name, is_synthetic from public.organisations order by name")).rows,
  accounts: Number((await client.query<{ count: string }>("select count(*) from auth.users")).rows[0]!.count),
}));
const real = organisations.filter((o) => !o.is_synthetic);
if (real.length > 0) {
  throw new Error(`Stopped. This database holds an organisation that is not marked "Demonstration only": ${real.map((o) => o.name).join(", ")}. Nothing was deleted.`);
}
console.log(`This deletes ${organisations.length} invented organisation(s) with every record in them, and ${accounts} user account(s), from ${onServer() ? "this server" : "the local database"}.`);
if (await confirmed("reset")) {
  // Asked before anything is deleted, because a password can be refused.
  const password = await demoPassword();
  await withDatabase(async (client) => {
    const { rows } = await client.query<{ name: string }>(`select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('public', 'app') order by 1`);
    await client.query("begin");
    await client.query(`truncate ${rows.map((t) => t.name).join(", ")} restart identity cascade`);
    await client.query("delete from auth.users");
    await client.query("commit");
  });
  console.log(`Emptied the ${onServer() ? "database" : "local database"}.`);
  await seedDemo(password);
}
