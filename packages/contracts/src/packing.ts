import { z } from "zod";

/**
 * Packing lists: one shared list for the trip, and one for each member that nobody else can read (the API's query only
 * ever returns the caller's own).
 */
export const packingItemBody = z.object({
  label: z.string().trim().min(1).max(80),
  quantity: z.number().int().min(1).max(99).nullish(),
  /** "shared": the group's list. "mine": the caller's own, private. */
  list: z.enum(["shared", "mine"]).default("shared"),
  /** Who brings it: a member's id. Shared list only. */
  bringer: z.string().min(1).max(64).nullish(),
});
export type PackingItemBody = z.input<typeof packingItemBody>;

export const packingItemPatch = packingItemBody.omit({ list: true }).partial();
export type PackingItemPatch = z.input<typeof packingItemPatch>;

export const packingCheckBody = z.object({ packed: z.boolean() });
export type PackingCheckBody = z.input<typeof packingCheckBody>;

export interface PackingItemView {
  id: string;
  label: string;
  quantity: number | null;
  list: "shared" | "mine";
  bringer: string | null;
  packed: boolean;
  createdAt: string;
}

export interface PackingView {
  tripId: string;
  members: { id: string; name: string }[];
  shared: PackingItemView[];
  /** The caller's own list. */
  mine: PackingItemView[];
  /** Whether the caller can change the shared list. Everyone can change their own. */
  canEdit: boolean;
  /** False for the demo account, which has no list of its own. */
  canKeepOwn: boolean;
  suggestions: { label: string; quantity: number | null; list: "shared" | "mine"; why: string }[];
}
