import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isHttps, preferenceCookieOptions, PROGRAMME_COOKIE, PROGRAMME_HEADER, sessionCookieOptions } from "@/server/cookies";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function contentSecurityPolicy(nonce: string): string {
  const development = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    // Bar widths and chart sizes are style attributes. Style sheets still need the nonce.
    `style-src 'self' ${development ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isHttps() ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** Bytes that are not text, such as %ff, cannot be part of any address here. Next.js itself would answer 500. */
function isText(path: string): boolean {
  try {
    decodeURIComponent(path);
    return true;
  } catch {
    return false;
  }
}

/** Refreshes the session and sets the security policy. Access itself is decided by the pages and the database. */
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy(nonce);
  const asked = request.nextUrl.searchParams.get("programme");
  // Whatever is not an ID stands for a programme that does not exist. A header could not carry every character of it.
  const programme = asked && !UUID.test(asked) ? "unknown" : asked;

  const build = () => {
    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", policy);
    headers.set("x-nonce", nonce);
    headers.set(PROGRAMME_HEADER, programme ?? "");
    const response = isText(request.nextUrl.pathname)
      ? NextResponse.next({ request: { headers } })
      : NextResponse.rewrite(new URL("/no-such-page", request.url), { request: { headers } });
    response.headers.set("Content-Security-Policy", policy);
    response.headers.set("Cache-Control", "private, no-store");
    if (isHttps()) response.headers.set("Strict-Transport-Security", "max-age=31536000");
    return response;
  };
  let response = build();

  if (process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY) {
    const supabase = createServerClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
      cookieOptions: sessionCookieOptions(),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list, headers) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = build();
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    });
    await supabase.auth.getClaims();
  }

  // Remembers the programme somebody is working on. Pages check it against what the person may see.
  if (programme && UUID.test(programme) && programme !== request.cookies.get(PROGRAMME_COOKIE)?.value) {
    response.cookies.set(PROGRAMME_COOKIE, programme, preferenceCookieOptions());
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/health|icon.svg|apple-icon.png|icons/|manifest.webmanifest|favicon.ico|print.css).*)"],
};
