import type { MetadataRoute } from "next";
import { absolute, SITE_URL } from "@/lib/public/site";

export const dynamic = "force-static";

/**
 * Search engines may read the public pages, not the app. This only asks: what keeps a trip private is the API's own
 * checks. "/t/" stays open so that a shared trip's own noindex can be read.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/trips/popular"],
      disallow: ["/trips/", "/routes/", "/invite/", "/me", "/admin", "/inbox", "/camera", "/share$", "/places/data"],
    },
    sitemap: absolute("/sitemap.xml"),
    host: SITE_URL,
  };
}
