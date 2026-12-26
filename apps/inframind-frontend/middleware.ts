import { NextResponse, type NextRequest } from "next/server";

/** Must match SESSION_COOKIE in apps/inframind-backend/src/services/auth.ts. */
const SESSION_COOKIE = "inframind_session";

/**
 * Sends visitors without a session cookie to /login before any page renders.
 * This only checks that the cookie exists: the backend verifies it on every
 * request, and the app shell handles an expired session (401) itself.
 */
export function middleware(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const login = new URL("/login", request.url);
  const { pathname, search } = request.nextUrl;
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except the public pages, the API proxy and static assets.
  matcher: [
    "/((?!login|register|reset-password|api|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
