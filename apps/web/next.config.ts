import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // The shared packages ship TypeScript source.
  transpilePackages: ["@trippr/contracts", "@trippr/rules"],
  poweredByHeader: false,
  // Lets the e2e server build alongside a running dev server.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // No development badge: every corner holds a control on some screen (the account button bottom-left on a laptop,
  // Home and Menu at either end of a phone's bottom bar, drawers' Close top-right), and over one it swallows the tap.
  // Build and runtime errors still open Next's overlay.
  devIndicators: false,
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
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default config;
