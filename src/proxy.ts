import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/forgot-password", "/reset-password"];

// Optimistic check only: pages verify the session against the database themselves.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.includes(pathname) || request.cookies.has("sos_session")) return NextResponse.next();
  const url = new URL("/login", request.url);
  // Come back here after signing in (e.g. a post opened from an email).
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|templates/).*)"],
};
