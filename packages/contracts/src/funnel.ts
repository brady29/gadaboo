import { z } from "zod";

/**
 * The first-party funnel: a count per UTC day for each step, with nothing about who took it and no cookie. The first
 * three are reported by the browser; the API counts the rest itself.
 */
export const CLIENT_STEPS = ["visit", "demo_started", "draft_made"] as const;
export type ClientStep = (typeof CLIENT_STEPS)[number];
export const FUNNEL_STEPS = [...CLIENT_STEPS, "account_created", "invite_sent", "invite_accepted", "friend_voted"] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export const FUNNEL_LABEL: Record<FunnelStep, string> = {
  visit: "Visits",
  demo_started: "Demo started",
  draft_made: "Draft made",
  account_created: "Account created",
  invite_sent: "Invite sent",
  invite_accepted: "Invite accepted",
  friend_voted: "First vote by an invited friend",
};

export const funnelBody = z.object({ step: z.enum(CLIENT_STEPS) }).strict();

export interface FunnelView {
  from: string;
  to: string;
  totals: Record<FunnelStep, number>;
  /** Newest day first; days with nothing counted are left out. */
  days: { day: string; counts: Partial<Record<FunnelStep, number>> }[];
}
