import { NextResponse, type NextRequest } from "next/server";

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

/** Continues (or rewrites) the request with a fresh nonce: Next stamps it on its scripts, the layout passes it on. */
function withCsp(req: NextRequest, rewriteTo?: URL): NextResponse {
  const value = nonce();
  const csp = policy(value);

  const headers = new Headers(req.headers);
  headers.set("x-nonce", value);
  headers.set("Content-Security-Policy", csp);

  const res = rewriteTo
    ? NextResponse.rewrite(rewriteTo, { request: { headers } })
    : NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  // trial run: reports Trusted Types problems in the console without blocking anything
  res.headers.set("Content-Security-Policy-Report-Only", "require-trusted-types-for 'script'");
  return res;
}

export function proxy(req: NextRequest) {
  return withCsp(req);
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
