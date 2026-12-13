import { NextResponse, type NextRequest } from "next/server";

const APP_ORIGIN = process.env.APP_ORIGIN ?? "http://app.localhost:3000";
const LANDING_ENABLED = false; // TODO switch and prob delete when done

function nonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

function policy(nonce: string): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    // only scripts carrying this request's nonce, plus what they load; dev needs eval for React's tooling
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'report-sample'${dev ? " 'unsafe-eval'" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}

/** Continues the request with a fresh nonce: Next stamps it on its own scripts, the layout passes it on. */
function withCsp(req: NextRequest): NextResponse {
  const value = nonce();
  const csp = policy(value);

  const headers = new Headers(req.headers);
  headers.set("x-nonce", value);
  headers.set("Content-Security-Policy", csp);

  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  // trial run: reports Trusted Types problems in the console without blocking anything
  res.headers.set("Content-Security-Policy-Report-Only", "require-trusted-types-for 'script'");
  return res;
}

export function proxy(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  const { pathname, search } = req.nextUrl;

  const isAppHost = host.startsWith("app.");

  if (isAppHost) {
    // the landing page must not be reachable on the app domain
    if (pathname === "/" || pathname.startsWith("/welcome")) {
      return NextResponse.redirect(new URL("/projects", req.url));
    }
    return withCsp(req);
  }

  // main domain: "/" shows the landing page, everything else goes to the app domain
  if (LANDING_ENABLED && pathname === "/") {
    return NextResponse.rewrite(new URL("/welcome", req.url));
  }
  return NextResponse.redirect(new URL(pathname + search, APP_ORIGIN));
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/|favicon.ico|.*\\..*).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
