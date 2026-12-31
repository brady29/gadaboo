import { PublicPage } from "@/components/public/page";
import { PlacesList } from "@/components/public/places-list";
import { publicMetadata } from "@/lib/public/metadata";
import { PLACES_TITLE, placesByCountry, placesDescription } from "@/lib/public/places";

export const dynamic = "force-static";
export const metadata = publicMetadata({ title: PLACES_TITLE, description: placesDescription(), path: "/places" });

export default function PlacesPage() {
  const groups = placesByCountry().map((c) => ({ iso: c.iso, name: c.name, places: c.places.map((p) => ({ name: p.name, slug: p.slug })) }));
  return (
    <PublicPage title={PLACES_TITLE} intro={placesDescription()} trail={[{ name: "Places", path: "/places" }]} width="max-w-5xl">
      <PlacesList groups={groups} />
    </PublicPage>
  );
}
