import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // The shared packages ship TypeScript source.
  transpilePackages: ["@gadaboo/contracts", "@gadaboo/rules"],
  poweredByHeader: false,
  // Lets the e2e server build alongside a running dev server.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // No development badge: every corner holds a control on some screen (the account button bottom-left on a laptop,
  // Home and Menu at either end of a phone's bottom bar, drawers' Close top-right), and over one it swallows the tap.
  // Build and runtime errors still open Next's overlay.
  devIndicators: false,
  // Every public page has a Markdown copy at its address with .md on the end (app/md).
  async rewrites() {
    return [
      // These two change with the database, so they are written on request.
      { source: "/trips/popular.md", destination: "/md-live/popular" },
      { source: "/data.md", destination: "/md-live/data" },
      { source: "/:page*.md", destination: "/md/:page*" },
    ];
  },
  // Hardening headers on every page. No CSP yet: Clerk, MapLibre's workers and Sentry need a carefully tuned one.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // SAMEORIGIN, not DENY: "Save for offline" opens the trip's pages in hidden same-origin frames.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // Gadaboo's own pages may use the microphone (voice notes, feature 15) and the camera (feature 8); nothing embedded may.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default config;
