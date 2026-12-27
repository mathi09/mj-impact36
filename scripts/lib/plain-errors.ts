/**
 * For commands that a person types: one sentence instead of a page of technical
 * output. Set DEBUG=1 to see everything.
 */

/** The same command has another name on a server (deploy/impact360.sh). */
export const command = (npmName: string, serverName: string, rest = ""): string =>
  process.env.PGHOST ? `./impact360.sh ${serverName} ${rest}`.trim() : `npm run ${npmName}${rest ? ` -- ${rest}` : ""}`;

process.on("uncaughtException", (error: Error & { code?: string; key?: string }) => {
  const noAnswer = error.code === "ECONNREFUSED" || /fetch failed/.test(`${error.message} ${error.key ?? ""}`);
  const start = process.env.PGHOST ? 'The database does not answer. Look at "./impact360.sh status".' : 'The local database does not answer. Run "npm run db:start", then try again.';
  console.error(process.env.DEBUG ? error : noAnswer ? start : error.message);
  process.exit(1);
});
