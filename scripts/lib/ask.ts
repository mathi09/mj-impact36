import { Writable } from "node:stream";
import { createInterface } from "node:readline/promises";

/** Asks for something that must not appear on the screen. */
export async function askSecret(question: string): Promise<string> {
  const nowhere = new Writable({ write: (_chunk, _encoding, done) => done() });
  // Before the question, so that not even a quick first letter shows.
  const prompt = createInterface({ input: process.stdin, output: nowhere, terminal: process.stdin.isTTY });
  process.stdout.write(question);
  // Without a keyboard the input ends before there is an answer.
  const answer = await Promise.race([prompt.question(""), new Promise<null>((done) => prompt.once("close", () => done(null)))]);
  prompt.close();
  process.stdout.write("\n");
  if (answer === null) throw new Error("Nothing was typed, so nothing was changed. Run this command in a terminal.");
  return answer;
}

/** A password from the environment or the prompt, never from the command line, where other programs could read it. */
export async function askPassword(variable: string, question: string): Promise<string> {
  const password = process.env[variable] || (await askSecret(`${question} (10 characters or more, with letters and digits; it is not shown): `));
  if (password.length < 10 || !/[a-z]/i.test(password) || !/\d/.test(password)) throw new Error("The password needs 10 characters or more, with letters and digits.");
  return password;
}
