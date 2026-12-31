import { StartPage } from "@/components/start-page";
import { publicMetadata } from "@/lib/public/metadata";
import { START_PAGE } from "@/lib/public/pages";

export const metadata = publicMetadata(START_PAGE);

export default function Start() {
  return <StartPage />;
}
