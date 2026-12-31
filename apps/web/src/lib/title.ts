"use client";

import { useEffect } from "react";

/**
 * The words in the browser tab: "Main route · Sample trip · Gadaboo". Screens of a trip are drawn in the browser, so
 * the server can only say "Gadaboo" for them; without this, each tab, bookmark and history entry reads the same, and a
 * screen reader announces nothing new when the page changes. Public pages also have a title from the server
 * (lib/public/metadata.ts), in the same words.
 */
export function pageTitle(...parts: (string | null | undefined | false)[]): string {
  const said = parts.filter((p): p is string => Boolean(p && p.trim()));
  return [...said, "Gadaboo"].join(" · ");
}

export function usePageTitle(...parts: (string | null | undefined | false)[]) {
  const title = pageTitle(...parts);
  useEffect(() => {
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    // The framework renders the server's title into the head when a page opens, sometimes after this runs and
    // sometimes as a new <title> element, so watch the whole head and put ours back while this screen is showing.
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => watch.disconnect();
  }, [title]);
}
