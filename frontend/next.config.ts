import type { NextConfig } from "next";

// The C# API listens on loopback only; the browser always talks to Next.js (one origin, no CORS).
const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:5000";

// Pages may only load and talk to this site, and no other site may show them in a frame.
// Scripts need 'unsafe-inline' because Next puts inline scripts in prerendered pages, and nonces don't work with
// cacheComponents. See node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Strict-Transport-Security", value: "max-age=2592000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
  // Production only: the dev server needs eval, and Replit's workspace shows it in a frame.
  // The API sets its own headers.
  async headers() {
    if (process.env.NODE_ENV !== "production") return [];
    return [{ source: "/((?!api/).*)", headers: securityHeaders }];
  },
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
