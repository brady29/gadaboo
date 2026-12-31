import { Home } from "@/components/my-trips";
import { HomeContentProvider } from "@/components/public/home-content";
import { HomeFaq, RouteShowcase } from "@/components/public/home-sections";
import { JsonLd } from "@/components/public/json-ld";
import { ProductView } from "@/components/public/product-view";
import { FAQ, showcase } from "@/lib/public/home";
import { faqLd, organizationLd, softwareLd, webSiteLd } from "@/lib/public/json-ld";
import { publicMetadata } from "@/lib/public/metadata";
import { demoCities, demoPicks, placeByCode } from "@/lib/public/places";
import { SITE_DESCRIPTION } from "@/lib/public/site";

export const dynamic = "force-static";
export const metadata = publicMetadata({ title: "Plan a group trip together", description: SITE_DESCRIPTION, path: "/" });

/** The demo opens on this city; any other is fetched when it is picked. */
const FIRST_CITY = "LIS";

/** My trips, or for someone signed out the welcome page, with the sections made here when the site is built. */
export default function HomePage() {
  const trip = showcase();
  const place = placeByCode(FIRST_CITY)!;
  return (
    <HomeContentProvider
      product={<ProductView trip={trip} />}
      route={<RouteShowcase trip={trip} />}
      faq={<HomeFaq />}
      demo={{ city: demoCities().find((c) => c.code === FIRST_CITY)!, picks: demoPicks(place) }}
    >
      <JsonLd data={[organizationLd(), webSiteLd(), softwareLd(), faqLd(FAQ)]} />
      <Home />
    </HomeContentProvider>
  );
}
