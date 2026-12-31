import { allPlaces, demoPicks, placeByCode } from "@/lib/public/places";

/** One city's ideas for the homepage's demo, fetched when someone picks the city. One static file per city. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => allPlaces().map((p) => ({ code: p.code }));

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const place = placeByCode((await params).code);
  return place ? Response.json(demoPicks(place)) : new Response("Not found", { status: 404 });
}
