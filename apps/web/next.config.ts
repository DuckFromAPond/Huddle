import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/** Security headers that are the same on every response. */
const SECURITY_HEADERS = [
  // no other site may show the app in an iframe (older browsers; frame-ancestors covers modern ones)
  { key: "X-Frame-Options", value: "DENY" },
  // never guess a file's type from its contents
  { key: "X-Content-Type-Options", value: "nosniff" },
  // other sites see only the origin, never the page path
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // features the app never uses, switched off for it and anything it embeds
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // HTTPS only. Start short; raise to 31536000 (a year) once production is confirmed working
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=300; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,

  poweredByHeader: false,

  // fail the build if there are any TypeScript errors
  typescript: {
    ignoreBuildErrors: false,
  },

  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
