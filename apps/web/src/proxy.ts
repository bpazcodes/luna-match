/**
 * Sends signed-out visitors from the Care team console to its sign-in page before
 * anything renders.
 *
 * Without this, /ops itself redirected to sign-in while it rendered. The browser then
 * still treated /ops as the current page, so the first click on "Sign in" re-opened /ops,
 * bounced back to the form and dropped the sign-in response; only a second click worked.
 *
 * A session whose passcode no longer works is still caught while rendering, which
 * shows "Your session ended".
 */
import { type NextRequest, NextResponse } from "next/server";

// Same name as OPS_COOKIE in lib/ops.ts. Proxy runs apart from the app, so it doesn't import it.
const OPS_COOKIE = "luna_ops";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/ops/login" || request.cookies.has(OPS_COOKIE)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/ops/login", request.url));
}

export const config = {
  matcher: ["/ops", "/ops/:path*"],
};
