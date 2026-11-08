import type { NextConfig } from "next";
import { withPlausibleProxy } from "next-plausible";

/**
 * Content Security Policy.
 *
 * `unsafe-inline` for styles is required by Tailwind's runtime style injection
 * and by the Lexical editor. Scripts allow `unsafe-eval` only outside
 * production, where React Fast Refresh needs it.
 *
 * `connect-src 'self'` is deliberate and load-bearing: a self-hosted Archon
 * must not be able to exfiltrate laboratory data to a third-party origin from
 * the browser. Adding an origin here weakens the data-sovereignty guarantee.
 */
const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: cspDirectives },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=(), payment=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // Type and lint errors are build failures.
  //
  // These were previously suppressed, which allowed a page referencing an
  // undefined component to ship and crash at runtime. For a system sold on
  // record integrity, a green build must mean the code compiles.
  eslint: {
    ignoreDuringBuilds: false,
  },
  typescript: {
    ignoreBuildErrors: false,
  },

  poweredByHeader: false,

  // Attachment payloads pass through Server Actions in a few flows.
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },

  // "/projects" was renamed to "/research" to match the one term the UI now
  // uses everywhere. Old bookmarks and emailed links still point at the
  // former path.
  async redirects() {
    return [
      {
        source: "/:orgSlug/projects/:path*",
        destination: "/:orgSlug/research/:path*",
        permanent: true,
      },
      {
        source: "/:orgSlug/projects",
        destination: "/:orgSlug/research",
        permanent: true,
      },
    ];
  },
};

// Proxied through our own origin (see PlausibleProvider in app/layout.tsx) so
// the browser never talks to plausible.io directly — that keeps the
// `connect-src 'self'` / `script-src 'self'` CSP above intact.
export default process.env.NEXT_PUBLIC_PLAUSIBLE_SRC
  ? withPlausibleProxy({ src: process.env.NEXT_PUBLIC_PLAUSIBLE_SRC })(nextConfig)
  : nextConfig;
