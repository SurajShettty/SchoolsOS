import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/signup", "/forgot-password", "/reset-password"];

// Optimistic check only: pages verify the session against the database themselves.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // The super admin area has its own session (and cookie), separate from school accounts.
  if (pathname === "/platform" || pathname.startsWith("/platform/")) {
    if (request.cookies.has("sos_platform_session")) {
      // Pages check the session themselves; this lets them send an expired one back here after sign-in.
      const headers = new Headers(request.headers);
      headers.set("x-platform-path", pathname + search);
      return NextResponse.next({ request: { headers } });
    }
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname === "/platform/login" ? "/platform" : pathname + search);
    return NextResponse.redirect(url);
  }
  if (PUBLIC.includes(pathname) || request.cookies.has("sos_session")) return NextResponse.next();
  // Machine endpoints check their own secret.
  if (pathname.startsWith("/api/cron/")) return NextResponse.next();
  // Calendar apps subscribe without signing in; the token in the address is the key.
  if (pathname.startsWith("/calendar/")) return NextResponse.next();
  const url = new URL("/login", request.url);
  // Come back here after signing in (e.g. a post opened from an email).
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // Public files. Browsers fetch the manifest and icons without the sign-in cookie, so they must not redirect.
  matcher: ["/((?!_next/|favicon.ico|templates/|icons/|icon.svg|apple-icon.png|manifest.webmanifest|sw.js|offline.html).*)"],
};
