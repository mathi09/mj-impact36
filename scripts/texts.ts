/**
 * npm run texts:export
 * npm run texts:import -- malay-texts.csv
 *
 * Writes every text of the screens in both languages to a spreadsheet, and
 * reads the corrections of the Malay texts back in.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import "./lib/plain-errors";
import { readCorrections, textsAsCsv, writeCorrections } from "./lib/texts";

const FOLDER = "src/i18n/messages";
const [action, file = "malay-texts.csv"] = process.argv.slice(2);

if (action === "export") {
  if (existsSync(file)) throw new Error(`The file ${file} is already there and may hold corrections. Rename or delete it first.`);
  writeFileSync(file, textsAsCsv(FOLDER));
  console.log(`Wrote ${file}. Open it in a spreadsheet and write a better Malay text into the column "Better wording".
Leave the column empty where the text is right, and leave the other columns as they are.
Parts in curly brackets such as {n} are filled in by the application. They have to stay in the text.
Save the file as CSV UTF-8. Then run: npm run texts:import -- ${file}`);
} else if (action === "import") {
  if (!existsSync(file)) throw new Error(`There is no file ${file}.`);
  const { changes, remarks, problems } = readCorrections(readFileSync(file), FOLDER);
  for (const { row, key, remark } of remarks) console.log(`Remark in row ${row} (${key}): ${remark}`);
  if (problems.length > 0) throw new Error(`${problems.join("\n")}\nNothing was changed. Correct ${problems.length === 1 ? "this row" : "these rows"}, then run the command again.`);
  writeCorrections(changes, FOLDER);
  console.log(changes.length === 0 ? "There is nothing to change." : `Changed ${changes.length} Malay text${changes.length === 1 ? "" : "s"} in ${FOLDER}. Run "npm test" next. It checks all texts.`);
} else {
  throw new Error("Use npm run texts:export or npm run texts:import -- malay-texts.csv.");
}
