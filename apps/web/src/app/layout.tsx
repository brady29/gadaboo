import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { AUTH_BOOT_SCRIPT } from "@/lib/session-hint";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { SITE_DESCRIPTION, SITE_URL } from "@/lib/public/site";
import { Providers } from "./providers";

// Overpass, drawn from highway signs, for titles and the logo and the logo, Public Sans for text, Chivo Mono for codes and times; all SIL Open Font License
// (see fonts/OFL.txt) and bundled, so builds never download fonts.
const overpass = localFont({ src: "./fonts/overpass-latin-wght-normal.woff2", weight: "100 900", variable: "--font-overpass", display: "swap" });
const publicSans = localFont({ src: "./fonts/public-sans-latin-wght-normal.woff2", weight: "100 900", variable: "--font-public-sans", display: "swap" });
const chivoMono = localFont({ src: "./fonts/chivo-mono-latin-wght-normal.woff2", weight: "100 900", variable: "--font-chivo-mono", display: "swap", preload: false });
const FONT_VARS = [overpass, publicSans, chivoMono].map((f) => f.variable).join(" ");

// Pages the server can name say so in their own metadata, and this template finishes it ("Lisbon · Gadaboo"). Screens
// drawn in the browser (a trip, My trips) start as "Gadaboo" and name themselves with usePageTitle, which writes the
// title again whenever the framework re-renders it.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Gadaboo", template: "%s · Gadaboo" },
  description: SITE_DESCRIPTION,
  applicationName: "Gadaboo",
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Gadaboo", statusBarStyle: "black-translucent" },
  // Invite links get pasted into group chats: say what the link is.
  openGraph: { type: "website", siteName: "Gadaboo", title: "Gadaboo: plan the big trip together", description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Gadaboo: plan the big trip together", description: SITE_DESCRIPTION },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The top of every screen is the black board.
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // data-theme is set before paint by the boot script, so React must not warn about it.
    <html lang="en" className={FONT_VARS} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT + AUTH_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
