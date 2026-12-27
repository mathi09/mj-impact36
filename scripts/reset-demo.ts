/** npm run demo:reset. Empties the disposable local database and adds the demonstration again. */
import pg from "pg";
import { confirmed } from "./lib/confirm";
import { assertDisposable, setting } from "./lib/local";
import "./lib/plain-errors";

assertDisposable();
const client = new pg.Client({ connectionString: setting("DATABASE_URL") });
await client.connect();
try {
  const { rows } = await client.query<{ name: string; is_synthetic: boolean }>("select name, is_synthetic from public.organisations order by name");
  const real = rows.filter((r) => !r.is_synthetic);
  if (real.length > 0) {
    console.error(`Stopped. This database holds an organisation that is not marked as synthetic: ${real.map((r) => r.name).join(", ")}. Nothing was deleted.`);
    process.exitCode = 1;
  } else {
    const users = await client.query<{ count: string }>("select count(*) from auth.users");
    console.log(`This deletes ${rows.length} synthetic organisation(s) with every record in them, and ${users.rows[0]!.count} user account(s), from the local database.`);
    if (await confirmed("reset")) {
      const tables = await client.query<{ name: string }>(
        `select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('public', 'app') order by 1`,
      );
      await client.query("begin");
      await client.query(`truncate ${tables.rows.map((t) => t.name).join(", ")} restart identity cascade`);
      await client.query("delete from auth.users");
      await client.query("commit");
      console.log("Emptied the local database.");
      await client.end();
      await import("./seed-demo");
    }
  }
} finally {
  await client.end().catch(() => {});
}
