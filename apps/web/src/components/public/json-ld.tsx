import { ldJson, type JsonLd as Data } from "@/lib/public/json-ld";

export function JsonLd({ data }: { data: Data | readonly Data[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />;
}
