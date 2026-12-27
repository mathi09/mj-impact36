/** Shared by the request proxy and the server. Kept free of server-only imports for that reason. */
export const ORG_COOKIE = "mji_org";
/** Tells layouts which programme an address asks for. Only the proxy sets it. */
export const PROGRAMME_HEADER = "x-mji-programme";
export const PROGRAMME_COOKIE = "mji_programme";
export const LANGUAGE_COOKIE = "mji_lang";

export const isHttps = () => (process.env.APP_URL ?? "").startsWith("https://");

export const sessionCookieOptions = () => ({ httpOnly: true, sameSite: "lax" as const, secure: isHttps(), path: "/" });

export const preferenceCookieOptions = () => ({ ...sessionCookieOptions(), maxAge: 60 * 60 * 24 * 365 });
