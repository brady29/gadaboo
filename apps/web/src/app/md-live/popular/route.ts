import { liveMarkdown, popularMarkdown } from "@/lib/public/live-pages";
import { fetchGallery } from "@/lib/share-server";

export const dynamic = "force-dynamic";

/** /trips/popular.md: the gallery as it is now (next.config.ts sends it here). */
export const GET = async () => liveMarkdown(popularMarkdown(await fetchGallery({ country: null, length: null })));
