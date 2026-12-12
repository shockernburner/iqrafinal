/**
 * True when a database call failed because the connection dropped or the
 * database was briefly unavailable (restarting, waking from sleep, out of
 * connections), not because of the query or the data. Work that hits one of
 * these should pause and be retried once the database is back, not be marked failed.
 */
export function isTransientDbError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string") {
    // Connection exceptions (08xxx), admin/crash shutdown or "cannot connect now" (57P01–57P03), too many connections.
    if (/^08/.test(code) || ["57P01", "57P02", "57P03", "53300"].includes(code)) return true;
    if (["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EAI_AGAIN"].includes(code)) return true;
  }
  return /Connection terminated|connection timeout|Client has encountered a connection error|timeout exceeded when trying to connect/i.test(
    error.message,
  );
}
