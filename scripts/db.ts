/**
 * npm run db:start, db:stop, db:update, db:reset, db:delete
 *
 * "stop" keeps the data. "update" adds what a newer version of the application
 * needs and keeps the data as well. "reset" empties the database and builds the
 * tables again. "delete" removes the database from this computer.
 *
 * The services read supabase/config.jsonc only when they are made, not when they
 * start again. So "update" and "reset" make them anew. Otherwise the sign-in
 * service would keep the settings of an older version.
 *
 * The local database has a password that anyone can look up. These commands put
 * it on a network that only this computer can reach, so that other people on the
 * same Wi-Fi cannot open it.
 */
import { spawnSync } from "node:child_process";
import { confirmed } from "./lib/confirm";
import { missingSteps } from "./lib/migrations";

const NETWORK = "mj-impact360-local";
const THIS_COMPUTER = ["com.docker.network.bridge.host_binding_ipv4", "127.0.0.1"] as const;
const COMMANDS: Record<string, string[][]> = {
  start: [["start"]],
  stop: [["stop"]],
  update: [["stop"], ["start"], ["migration", "up"]],
  reset: [["stop", "--no-backup"], ["start"]],
  delete: [["stop", "--no-backup"]],
};

const name = process.argv[2] ?? "";
const steps = COMMANDS[name];
if (!steps) {
  console.error("Use: npm run db:start, db:stop, db:update, db:reset or db:delete");
  process.exit(1);
}
const docker = (...args: string[]) => spawnSync("docker", args, { encoding: "utf8" });

if (docker("info").status !== 0) {
  console.error("Docker is not running. Start it, then try again.");
  process.exit(1);
}
const network = docker("network", "inspect", NETWORK, "--format", "{{json .Options}}");
if (network.status !== 0) {
  const created = docker("network", "create", "--opt", THIS_COMPUTER.join("="), NETWORK);
  if (created.status !== 0) {
    console.error(`Could not create the private network: ${created.stderr.trim()}`);
    process.exit(1);
  }
} else if ((JSON.parse(network.stdout) as Record<string, string> | null)?.[THIS_COMPUTER[0]] !== THIS_COMPUTER[1]) {
  console.error(`The Docker network ${NETWORK} is open to other computers. Remove it with "docker network rm ${NETWORK}", then try again.`);
  process.exit(1);
}
if (name === "reset" || name === "delete") {
  console.log("This deletes every organisation, participant, report and account in the local database. Files in the folder backups stay.");
  if (!(await confirmed(name))) process.exit();
}
for (const step of steps) {
  // npx is a script on Windows, so it needs a shell there. Nothing here comes from outside this file.
  const { status } = spawnSync("npx", ["supabase", ...step, "--network-id", NETWORK], { stdio: "inherit", shell: process.platform === "win32" });
  if (status !== 0) process.exit(status ?? 1);
}
// Starting does not touch the tables, so a newer version of the application could meet older ones.
if (name === "start" && missingSteps().length > 0) {
  console.log('\nThis database was made with an older version of the application. Before you go on, run "npm run db:update". Your data stays.');
}
