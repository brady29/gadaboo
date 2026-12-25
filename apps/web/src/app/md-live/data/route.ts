import type { DataSourcesResponse } from "@gadaboo/contracts";
import { dataMarkdown, liveMarkdown } from "@/lib/public/live-pages";
import { fetchPublic } from "@/lib/public-api";

export const dynamic = "force-dynamic";

/** /data.md: the sources as they are now (next.config.ts sends it here). */
export const GET = async () => liveMarkdown(dataMarkdown(await fetchPublic<DataSourcesResponse>("/data/sources")));
