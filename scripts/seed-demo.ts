/** npm run seed:demo. Adds the fictional demonstration to a local database, once. */
import { maybe } from "../src/data/client";
import { demoPassword, seedDemo } from "./demo/seed";
import { assertDisposable, privileged } from "./lib/local";
import { assertUpToDate } from "./lib/migrations";
import "./lib/plain-errors";

assertDisposable();
assertUpToDate();
if (maybe(await privileged().from("organisations").select("id").eq("slug", "seri-padi").maybeSingle())) {
  console.log('The demonstration is already in this database, so nothing was added. To start again with fresh dates, run "npm run demo:reset".');
} else {
  await seedDemo(await demoPassword());
}
