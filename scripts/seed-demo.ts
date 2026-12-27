/** npm run seed:demo. Adds the fictional demonstration to a local database, once. */
import { maybe } from "../src/data/client";
import { buildDemo } from "./demo/build";
import { ACCOUNTS, DEFAULT_PASSWORD } from "./demo/data";
import { assertDisposable, privileged } from "./lib/local";
import "./lib/plain-errors";

assertDisposable();
const password = process.env.DEMO_PASSWORD || DEFAULT_PASSWORD;

const existing = maybe(await privileged().from("organisations").select("id").eq("slug", "seri-padi").maybeSingle());
if (existing) {
  console.log('The demonstration is already in this database, so nothing was added. To start again with fresh dates, run "npm run demo:reset".');
  process.exit(0);
}

console.log("Adding the demonstration. Everyone in it is invented.");
await buildDemo(password);
console.log(`
Done. Open ${process.env.APP_URL ?? "http://127.0.0.1:3000"} and sign in with one of these accounts:

  Programme manager        ${ACCOUNTS.manager.email}
  Coach, Alor Setar        ${ACCOUNTS.coachA.email}
  Coach, Sungai Petani     ${ACCOUNTS.coachB.email}
  Organisation admin       ${ACCOUNTS.admin.email}
  Funder                   ${ACCOUNTS.funder.email}
  Platform admin           ${ACCOUNTS.platform.email}
  Second organisation      ${ACCOUNTS.otherManager.email}

  Password for all of them ${process.env.DEMO_PASSWORD ? "(the value of DEMO_PASSWORD)" : DEFAULT_PASSWORD}
`);
