"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { DemoCity, DemoPick } from "@/lib/city-demo";

/**
 * What the server made for the homepage when the site was built: finished sections, and the demo's first city. They
 * come through a context because the welcome page is drawn deep inside the sign-in check (shell.tsx, RequireAuth).
 */
export interface HomeContent {
  product: ReactNode;
  route: ReactNode;
  faq: ReactNode;
  demo: { city: DemoCity; picks: DemoPick[] };
}

const Content = createContext<HomeContent | null>(null);

export function HomeContentProvider({ children, ...content }: HomeContent & { children: ReactNode }) {
  return <Content.Provider value={content}>{children}</Content.Provider>;
}

export const useHomeContent = () => useContext(Content);
