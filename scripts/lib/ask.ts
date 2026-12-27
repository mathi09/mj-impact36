import { Writable } from "node:stream";
import { createInterface } from "node:readline/promises";

/** Asks for something that must not appear on the screen. */
export async function askSecret(question: string): Promise<string> {
  process.stdout.write(question);
  const nowhere = new Writable({ write: (_chunk, _encoding, done) => done() });
  const prompt = createInterface({ input: process.stdin, output: nowhere, terminal: process.stdin.isTTY });
  const answer = await prompt.question("");
  prompt.close();
  process.stdout.write("\n");
  return answer;
}

/** A password from the environment or the prompt, never from the command line, where other programs could read it. */
export async function askPassword(variable: string, question: string): Promise<string> {
  const password = process.env[variable] || (await askSecret(`${question} (10 characters or more, with letters and digits; it is not shown): `));
  if (password.length < 10 || !/[a-z]/i.test(password) || !/\d/.test(password)) throw new Error("The password needs 10 characters or more, with letters and digits.");
  return password;
}
