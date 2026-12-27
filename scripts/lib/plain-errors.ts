/**
 * For commands that a person types: one sentence instead of a page of technical
 * output. Set DEBUG=1 to see everything.
 */
process.on("uncaughtException", (error: Error & { code?: string; key?: string }) => {
  const noAnswer = error.code === "ECONNREFUSED" || /fetch failed/.test(`${error.message} ${error.key ?? ""}`);
  console.error(process.env.DEBUG ? error : noAnswer ? 'The local database does not answer. Run "npm run db:start", then try again.' : error.message);
  process.exit(1);
});
