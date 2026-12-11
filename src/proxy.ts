import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: pages verify the session against the database themselves.
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("sos_session");
  const { pathname } = request.nextUrl;
  if (!hasSession && pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|login).*)"],
};
