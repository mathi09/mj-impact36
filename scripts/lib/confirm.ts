import { createInterface } from "node:readline/promises";

/** Asks for a word before something is deleted. "--yes" answers in advance. */
export async function confirmed(word: string): Promise<boolean> {
  if (process.argv.includes("--yes")) return true;
  if (process.stdin.isTTY) {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question(`Type "${word}" to continue: `);
    prompt.close();
    if (answer.trim() === word) return true;
  }
  console.log(`Nothing was changed. Add ${process.env.PGHOST ? "" : "-- "}--yes to skip the question.`);
  process.exitCode = 1;
  return false;
}
