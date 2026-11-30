import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth/constants";

/**
 * Optimistic check only: visitors with no session cookie are sent to the
 * login page before any page renders. This is a convenience, not the
 * security boundary — every page and API route verifies the session and the
 * caller's access to the document itself.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE_NAME)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Pages only: not the API (it answers 401 itself), the login page or assets.
  matcher: ["/", "/docs/:path*"],
};
