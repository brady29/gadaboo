import { WrittenPage } from "@/components/public/written-page";
import { SUPPORT } from "@/content/site-pages";
import { publicMetadata } from "@/lib/public/metadata";

export const dynamic = "force-static";
export const metadata = publicMetadata(SUPPORT);

export default function Page() {
  return <WrittenPage page={SUPPORT} />;
}
