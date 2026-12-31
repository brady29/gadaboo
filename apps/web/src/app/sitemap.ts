import type { MetadataRoute } from "next";
import { publicPages } from "@/lib/public/pages";
import { absolute } from "@/lib/public/site";

export const dynamic = "force-static";

/** The site's own public pages. Trips people share are found through Popular trips. */
export default function sitemap(): MetadataRoute.Sitemap {
  return publicPages().map((p) => ({ url: absolute(p.path), ...(p.updated ? { lastModified: p.updated } : {}) }));
}
