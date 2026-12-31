import { WrittenPage } from "@/components/public/written-page";
import { COMPARE } from "@/content/site-pages";
import { publicMetadata } from "@/lib/public/metadata";

export const dynamic = "force-static";
export const metadata = publicMetadata(COMPARE);

export default function Page() {
  return <WrittenPage page={COMPARE} />;
}
