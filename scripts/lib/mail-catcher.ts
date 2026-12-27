import { createServer as createWebServer } from "node:http";
import { createServer, type AddressInfo, type Server } from "node:net";

export interface CaughtMail {
  from: string;
  to: string;
  subject: string;
  text: string;
  /** Header lines as they were sent. */
  headers: string[];
}

const KNOWN = new Set(["EHLO", "HELO", "MAIL", "RCPT", "RSET", "NOOP"]);

const bytes = (text: string): string => Buffer.from(text, "latin1").toString("utf8");
const quotedPrintable = (text: string): string => bytes(text.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))));

/** Words with letters outside plain English arrive as =?UTF-8?Q?...?= or =?UTF-8?B?...?= */
const decodeHeader = (value: string): string =>
  value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?utf-8\?([qb])\?([^?]*)\?=/gi, (_, kind: string, word: string) =>
      kind.toLowerCase() === "b" ? Buffer.from(word, "base64").toString("utf8") : quotedPrintable(word.replaceAll("_", " ")),
    );

function read(raw: string, from: string, to: string): CaughtMail {
  const gap = raw.indexOf("\r\n\r\n");
  const headers = raw.slice(0, gap).replace(/\r\n[ \t]+/g, " ").split("\r\n");
  const body = raw.slice(gap + 4);
  const header = (name: string) => headers.find((line) => line.toLowerCase().startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? "";
  const encoding = header("content-transfer-encoding").toLowerCase();
  const text = encoding === "base64" ? Buffer.from(body, "base64").toString("utf8") : encoding === "quoted-printable" ? quotedPrintable(body) : bytes(body);
  return { from, to, subject: decodeHeader(header("subject")), text: text.replaceAll("\r\n", "\n").trim(), headers };
}

const listen = async (server: Server, port: number): Promise<number> => {
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
};

/**
 * A mail server for this computer only. It accepts messages, delivers none of
 * them and shows them on a page. An address that starts with "refused" is
 * turned away, to see what happens when a message cannot be sent.
 */
export async function startMailCatcher({ smtpPort = 0, webPort = 0, onMail }: { smtpPort?: number; webPort?: number; onMail?: (mail: CaughtMail) => void } = {}) {
  const caught: CaughtMail[] = [];
  const smtp = createServer((socket) => {
    let waiting = "";
    let from = "";
    let to: string[] = [];
    let inMessage = false;
    const say = (line: string) => socket.write(`${line}\r\n`);
    const address = (line: string) => /<([^>]*)>/.exec(line)?.[1] ?? "";
    socket.setEncoding("latin1").on("error", () => socket.destroy());
    say("220 mail catcher");
    socket.on("data", (chunk: string) => {
      waiting += chunk;
      while (true) {
        const end = waiting.indexOf(inMessage ? "\r\n.\r\n" : "\r\n");
        if (end < 0) return;
        const part = waiting.slice(0, end);
        waiting = waiting.slice(end + (inMessage ? 5 : 2));
        if (inMessage) {
          inMessage = false;
          for (const one of to) {
            const mail = read(part.replace(/^\.\./gm, "."), from, one);
            caught.push(mail);
            onMail?.(mail);
          }
          say("250 Kept");
          continue;
        }
        const command = part.slice(0, 4).toUpperCase();
        if (command === "MAIL") [from, to] = [address(part), []];
        if (command === "RCPT") {
          if (address(part).startsWith("refused")) {
            say("550 No such person");
            continue;
          }
          to.push(address(part));
        }
        if (command === "QUIT") {
          say("221 Goodbye");
          socket.end();
          return;
        }
        inMessage = command === "DATA";
        say(inMessage ? "354 Go ahead" : KNOWN.has(command) ? "250 OK" : "502 Not offered here");
      }
    });
  });
  const web = createWebServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/messages") {
      const to = url.searchParams.get("to");
      response.setHeader("Content-Type", "application/json; charset=utf-8");
      response.end(JSON.stringify(caught.filter((mail) => !to || mail.to === to)));
      return;
    }
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.end([...caught].reverse().map((mail) => `To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`).join(`\n${"=".repeat(60)}\n\n`) || "No messages yet. Load this page again after sending one.\n");
  });
  const ports = { smtp: await listen(smtp, smtpPort), web: await listen(web, webPort) };
  return { ports, caught, stop: () => Promise.all([smtp, web].map((server) => new Promise((done) => server.close(done)))) };
}
