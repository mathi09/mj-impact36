/** Shared by "npm run seed:demo", "npm run demo:reset" and, on a server, "./impact360.sh demo". */
import { askPassword } from "../lib/ask";
import { onServer } from "../lib/postgres";
import { buildDemo } from "./build";
import { ACCOUNTS, DEFAULT_PASSWORD } from "./data";

/** The usual password is printed in the README, so a server that others can reach needs one of its own. */
export const demoPassword = async (): Promise<string> =>
  onServer() ? askPassword("DEMO_PASSWORD", "A password for all accounts of the demonstration") : process.env.DEMO_PASSWORD || DEFAULT_PASSWORD;

export async function seedDemo(password: string): Promise<void> {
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

  Password for all of them ${password === DEFAULT_PASSWORD ? DEFAULT_PASSWORD : "(the one you chose)"}
`);
}
