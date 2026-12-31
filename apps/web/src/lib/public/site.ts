/**
 * Where the site lives, for canonical links, the sitemap, link previews and the Markdown copies.
 * NEXT_PUBLIC_SITE_URL first, then the production address Vercel names, then this machine.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/+$/, "");

export const SITE_DESCRIPTION =
  "Plan the big trip together. Gadaboo drafts a route for your group, checks it for visa days and fixed dates, and keeps ideas, bookings and the budget in one place.";

/** The project's public repository: its issues are the contact of last resort when no support address is set. */
export const REPO_URL = "https://github.com/brady29/gadaboo";

/** Who runs this site, for the privacy and terms pages: a person's or company's name in NEXT_PUBLIC_OPERATOR_NAME. */
export const operatorName = (name = process.env.NEXT_PUBLIC_OPERATOR_NAME): string | null => name?.trim() || null;

/** Where someone writes for help: NEXT_PUBLIC_SUPPORT_EMAIL when the owner set one, otherwise the repository's issues. */
export function supportContact(email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL): { href: string; label: string; email: boolean } {
  const address = email?.trim();
  return address ? { href: `mailto:${address}`, label: address, email: true } : { href: `${REPO_URL}/issues`, label: "the project's GitHub issues", email: false };
}

export const absolute = (path: string) => (path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`);

/** The Markdown copy of a page: "/guides/x" is at "/guides/x.md", and the home page at "/index.md". */
export const markdownPath = (path: string) => (path === "/" ? "/index.md" : `${path}.md`);
