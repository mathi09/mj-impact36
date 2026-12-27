/**
 * npm run db:backup
 * npm run db:restore -- backups/<file>
 *
 * Copies the database to a file and puts it back. The file holds names, phone
 * numbers and password hashes. With BACKUP_PASSPHRASE it is encrypted. Without
 * it, keep the file on an encrypted disk and treat it like the paper
 * registration forms.
 *
 * On a server, "daily" keeps running and makes one every day, and "check" says
 * whether the newest one is recent.
 */
import { basename } from "node:path";
import { config } from "dotenv";
import { askSecret } from "./lib/ask";
import { everyDay, isEmpty, isRecent, makeBackup, readBackup, replaceWith, summary } from "./lib/backup";
import { confirmed } from "./lib/confirm";
import { command } from "./lib/plain-errors";
import { onServer } from "./lib/postgres";

config({ path: ".env.local", quiet: true });

async function restore(file: string): Promise<void> {
  let content = readBackup(file, process.env.BACKUP_PASSPHRASE || "");
  if (content === "locked" && process.stdin.isTTY) content = readBackup(file, await askSecret("Passphrase of this backup (it is not shown): "));
  if (content === "locked") throw new Error("The passphrase does not fit this backup, or the file was changed.");
  if (content.isOlder) console.log("This backup was made with an older version of the application. Its tables are brought up to date after the rows are back.");
  console.log(`This replaces everything in the database (${isEmpty() ? "it has no tables yet" : summary()}) with the content of ${basename(file)}.`);
  if (!(await confirmed("restore"))) return;
  replaceWith(content.rebuild);
  console.log(`Restored: ${summary()}. Everyone has to sign in again.`);
  console.log("Personal details that were removed after this backup was made are back. Remove them again (see docs/RETENTION.md).");
}

/** On a server the folder has another name outside the container. */
const shown = (file: string) => (onServer() ? basename(file) : file);

const [action, file] = process.argv.slice(2);
try {
  if (action === "backup" && isEmpty()) {
    console.log("The database has no tables yet, so there is nothing to back up.");
  } else if (action === "backup") {
    const { file: name, bytes, sealed, removed } = makeBackup();
    console.log(`Saved ${shown(name)} (${Math.ceil(bytes / 1024)} KB${sealed ? ", encrypted" : ""}): ${summary()}.`);
    if (removed.length) console.log(`Removed ${removed.length} old backup(s).`);
    console.log(
      sealed
        ? "Store a copy away from this computer, and the passphrase in another place than the copy. Without the passphrase nobody can open the file."
        : "The file is not encrypted and holds names, phone numbers and password hashes. Store a copy somewhere safe, away from this computer. Set BACKUP_PASSPHRASE to encrypt the next one.",
    );
  } else if (action === "restore" && file && !file.startsWith("--")) {
    await restore(file);
  } else if (action === "daily") {
    const clock = process.env.BACKUP_AT || "02:30";
    console.log(`One backup every day at ${clock}, Malaysian time.`);
    await everyDay(clock);
  } else if (action === "check") {
    process.exitCode = isRecent() ? 0 : 1;
  } else {
    throw new Error(`Use: ${command("db:backup", "backup")}, or ${command("db:restore", "restore", "backups/<file>")}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (action === "restore") console.error("The database was not changed.");
  process.exitCode = 1;
}
