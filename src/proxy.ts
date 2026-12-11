import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/signup", "/forgot-password", "/reset-password"];

// Optimistic check only: pages verify the session against the database themselves.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.includes(pathname) || request.cookies.has("sos_session")) return NextResponse.next();
  // Machine endpoints check their own secret.
  if (pathname.startsWith("/api/cron/")) return NextResponse.next();
  const url = new URL("/login", request.url);
  // Come back here after signing in (e.g. a post opened from an email).
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // Public files. Browsers fetch the manifest and icons without the sign-in cookie, so they must not redirect.
  matcher: ["/((?!_next/|favicon.ico|templates/|icons/|icon.svg|apple-icon.png|manifest.webmanifest|sw.js|offline.html).*)"],
};
