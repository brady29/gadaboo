/** One of the site's own written pages. `markdown` may use what lib/public/prose.ts reads; links within the site start with "/". */
export interface ContentPage {
  path: string;
  title: string;
  description: string;
  /** ISO dates. */
  published: string;
  updated: string;
  markdown: string;
}

export interface PlanningGuide extends ContentPage {
  slug: string;
  topic: "Planning together" | "Visas and borders";
}

/** Under every planning guide, the way the app labels what an AI helped write. */
export const GUIDE_AI_LABEL = "Written with AI help; check details before you go.";
