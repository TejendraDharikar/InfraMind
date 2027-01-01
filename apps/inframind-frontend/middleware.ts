import { NextResponse, type NextRequest } from "next/server";

/** Must match SESSION_COOKIE in apps/inframind-backend/src/services/auth.ts. */
const SESSION_COOKIE = "inframind_session";
/** The public home page, shown at / to visitors without a session. */
const WELCOME = "/welcome";

/**
 * Shows visitors without a session cookie the public home page at /, and sends
 * them to /login from any other page. This only checks that the cookie exists:
 * the backend verifies it on every request, and the app shell handles an
 * expired session (401) itself.
 */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // One address for the home page, so search engines don't see it twice.
  if (pathname === WELCOME) return NextResponse.redirect(new URL("/", request.url), 308);
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  if (pathname === "/") return NextResponse.rewrite(new URL(WELCOME, request.url));

  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except the public pages, the API proxy and static files.
  matcher: [
    "/((?!login|register|reset-password|api|_next/static|_next/image|robots\\.txt|sitemap\\.xml|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
