import Link from "next/link";

/** The public pages, for the foot of the homepage and of each of them. */
const LINKS: readonly { title: string; links: readonly [string, string][] }[] = [
  {
    title: "Plan",
    links: [
      ["/places", "Places"],
      ["/guides", "Planning guides"],
      ["/trips/popular", "Popular trips"],
      ["/sample", "Sample trip"],
    ],
  },
  {
    title: "Gadaboo",
    links: [
      ["/guide", "How it works"],
      ["/about", "About"],
      ["/changelog", "What's new"],
      ["/compare/agoroam", "Gadaboo and Agoroam"],
    ],
  },
  {
    title: "Help and small print",
    links: [
      ["/support", "Support"],
      ["/privacy", "Privacy"],
      ["/terms", "Terms"],
      ["/data", "Where the places come from"],
    ],
  },
];

export function PublicFooter({ width = "max-w-[93rem]" }: { width?: string }) {
  return (
    <footer className={`mx-4 mt-16 ${width} border-t border-line pb-10 pt-8 text-sm text-ink-soft sm:mx-6 min-[96rem]:mx-auto`} data-testid="public-footer">
      <nav aria-label="More about Gadaboo" className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
        {LINKS.map((group) => (
          <div key={group.title}>
            <h2 className="font-semibold text-ink">{group.title}</h2>
            <ul className="mt-2">
              {group.links.map(([href, label]) => (
                <li key={href}>
                  {/* Not prefetched: opening the sample or a gallery page counts a view. */}
                  <Link href={href} prefetch={false} className="inline-block py-1 underline-offset-4 hover:text-ink hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <p className="mt-8">
        Made by{" "}
        <a href="https://github.com/brady29" className="font-semibold text-ink underline underline-offset-4">
          Brady Walintschek
        </a>
        , first for one group&apos;s month-long trip.
      </p>
    </footer>
  );
}
