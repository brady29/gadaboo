import { absolute, REPO_URL, SITE_DESCRIPTION, SITE_URL } from "./site";

/*
 * Structured data for search engines (schema.org, as JSON-LD). It says only what the page itself says: no ratings,
 * reviews or company details, because Gadaboo has none to give.
 */

export type JsonLd = Record<string, unknown>;

const ORG_ID = `${SITE_URL}/#organization`;
const publisher = { "@id": ORG_ID };

export const organizationLd = (): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": ORG_ID,
  name: "Gadaboo",
  url: absolute("/"),
  logo: absolute("/icons/icon.svg"),
  sameAs: [REPO_URL],
});

export const webSiteLd = (): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Gadaboo",
  url: absolute("/"),
  description: SITE_DESCRIPTION,
  inLanguage: "en",
  publisher,
});

export const softwareLd = (): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Gadaboo",
  url: absolute("/"),
  description: SITE_DESCRIPTION,
  applicationCategory: "TravelApplication",
  operatingSystem: "Any (web browser)",
  offers: { "@type": "Offer", price: "0", priceCurrency: "CAD" },
  publisher,
});

export const faqLd = (items: readonly { q: string; a: string }[]): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: items.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

/** The trail to a page, home first. */
export const breadcrumbLd = (trail: readonly { name: string; path: string }[]): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [{ name: "Gadaboo", path: "/" }, ...trail].map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: absolute(t.path) })),
});

export const articleLd = (a: { title: string; description: string; path: string; published: string; updated: string }): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "Article",
  headline: a.title,
  description: a.description,
  url: absolute(a.path),
  mainEntityOfPage: absolute(a.path),
  datePublished: a.published,
  dateModified: a.updated,
  inLanguage: "en",
  author: publisher,
  publisher,
});

export const destinationLd = (d: { name: string; country: string; path: string; description: string; lat: number; lon: number; attractions: readonly { name: string; description: string; lat: number; lon: number }[] }): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "TouristDestination",
  name: d.name,
  description: d.description,
  url: absolute(d.path),
  geo: { "@type": "GeoCoordinates", latitude: d.lat, longitude: d.lon },
  containedInPlace: { "@type": "Country", name: d.country },
  includesAttraction: d.attractions.map((a) => ({
    "@type": "TouristAttraction",
    name: a.name,
    description: a.description,
    geo: { "@type": "GeoCoordinates", latitude: a.lat, longitude: a.lon },
  })),
});

/** JSON that is safe inside a script tag: "<" can't close it. */
export const ldJson = (data: JsonLd | readonly JsonLd[]) => JSON.stringify(data).replace(/</g, "\\u003c");
