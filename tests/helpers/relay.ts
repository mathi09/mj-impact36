/**
 * Stands between a copy of the application and the local services, and breaks
 * the connection for one person on request. Everybody else goes on working.
 */
import { createServer, request } from "node:http";
import { setting } from "../../scripts/lib/local";

const services = new URL(setting("SUPABASE_URL"));
const away = new Set<string>();

/** The person a request speaks for, from the token it carries. */
function personIn(authorization = ""): string {
  const claims = /^Bearer [\w-]+\.([\w-]+)\./.exec(authorization)?.[1];
  return claims ? JSON.parse(Buffer.from(claims, "base64url").toString()).sub : "";
}

createServer((incoming, outgoing) => {
  const [, change, person] = /^\/(away|back)\/([\w-]+)$/.exec(incoming.url!) ?? [];
  if (change) {
    if (change === "away") away.add(person!);
    else away.delete(person!);
    outgoing.end();
    return;
  }
  if (away.has(personIn(incoming.headers.authorization))) {
    incoming.socket.destroy();
    return;
  }
  const onward = request(services, { method: incoming.method, path: incoming.url, headers: incoming.headers }, (answer) => {
    outgoing.writeHead(answer.statusCode!, answer.headers);
    answer.pipe(outgoing);
  });
  onward.on("error", () => outgoing.destroy());
  incoming.pipe(onward);
}).listen(Number(setting("RELAY_PORT")), "127.0.0.1");
