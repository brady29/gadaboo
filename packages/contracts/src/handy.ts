import { z } from "zod";

/**
 * "Keep at hand": the door code, the wifi, the host's number. Members only. It is never part of a public share, a copy
 * of the trip, the demo, or what the assistant is told.
 */
export const HANDY_KINDS = ["door", "wifi", "phone", "note"] as const;
export type HandyKind = (typeof HANDY_KINDS)[number];

export const HANDY_LABEL: Record<HandyKind, string> = { door: "Door code", wifi: "Wifi", phone: "Phone number", note: "Note" };

const label = z.string().trim().max(60);
const phone = /^\+?[\d\s().-]{3,30}$/;

const fields = z.object({
  kind: z.enum(HANDY_KINDS),
  /** Whose number, or which door; optional. */
  label: label.nullish(),
  /** The code, the network's name, the number or the note. */
  value: z.string().trim().min(1).max(300),
  /** The wifi password. */
  secret: z.string().trim().max(120).nullish(),
  /** A stop on one of the trip's routes. */
  stopId: z.string().min(1).max(64).nullish(),
});
const phoneIsPhone = { message: "That doesn't look like a phone number", path: ["value"] };

export const handyBody = fields.refine((b) => b.kind !== "phone" || phone.test(b.value), phoneIsPhone);
export type HandyBody = z.input<typeof handyBody>;

export interface HandyItem {
  id: string;
  kind: HandyKind;
  label: string | null;
  value: string;
  secret: string | null;
  stopId: string | null;
  /** The stop's city, when the item belongs to one that still exists. */
  stopName: string | null;
  createdAt: string;
}

export interface HandyView {
  items: HandyItem[];
  canEdit: boolean;
}
