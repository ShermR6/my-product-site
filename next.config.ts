import type { NextConfig } from "next";

// CSP applied in production only — dev needs eval/websockets for HMR.
// 'unsafe-inline' is required for Next's inline bootstrap scripts and the
// site's inline styles. PostHog (*.i.posthog.com) is the only external script
// host. tiles.openfreemap.org serves the web app's map tiles and label fonts;
// the map's worker is our own file under /maplibre.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://*.i.posthog.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://m.media-amazon.com",
  "font-src 'self'",
  "connect-src 'self' https://*.i.posthog.com https://api.mapbox.com https://tiles.openfreemap.org https://elevation-tiles-prod.s3.amazonaws.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  // The airport search route reads this file at runtime; make sure it ships
  // with that function on Vercel.
  outputFileTracingIncludes: {
    "/api/airports": ["./lib/data/airports.json"],
  },
  // Every deployment keeps its functions, and Vercel's Functions Storage
  // (10 GB) counts all of them. Prisma's package ships wasm and edge engines
  // for five databases; we only use the Node engine (runtime/library.js plus
  // the native .so.node), so those are left out of every function. Same for
  // Windows-only files that come from building on Andrew's PC.
  outputFileTracingExcludes: {
    "*": [
      "node_modules/@prisma/client/runtime/query_engine_bg.*",
      "node_modules/@prisma/client/runtime/query_compiler_bg.*",
      "node_modules/@prisma/client/runtime/wasm-*",
      "node_modules/@prisma/client/runtime/edge*",
      "node_modules/@prisma/client/runtime/react-native.js",
      "node_modules/.prisma/client/query_engine_bg.*",
      "node_modules/.prisma/client/wasm*",
      "node_modules/.prisma/client/edge.js",
      "node_modules/.prisma/client/*.tmp*",
      "node_modules/.prisma/client/query_engine-windows*",
      "node_modules/@img/sharp-win32*/**",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Content-Security-Policy", value: csp }]
            : []),
        ],
      },
      {
        // Aircraft models are requested with ?v=<hash of the file>, so a browser can keep them.
        source: "/models/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/groundstationdevices",
        destination: "/groundstationkit",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
