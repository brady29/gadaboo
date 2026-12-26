import { WrittenPage } from "@/components/public/written-page";
import { PRIVACY } from "@/content/site-pages";
import { publicMetadata } from "@/lib/public/metadata";

// OWNER: please review the text (content/site-pages.ts) before relying on it.

export const dynamic = "force-static";
export const metadata = publicMetadata(PRIVACY);

export default function Page() {
  return <WrittenPage page={PRIVACY} />;
}
