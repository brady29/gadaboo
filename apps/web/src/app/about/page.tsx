import { WrittenPage } from "@/components/public/written-page";
import { ABOUT } from "@/content/site-pages";
import { publicMetadata } from "@/lib/public/metadata";

export const dynamic = "force-static";
export const metadata = publicMetadata(ABOUT);

export default function Page() {
  return <WrittenPage page={ABOUT} />;
}
