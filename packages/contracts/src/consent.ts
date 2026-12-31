import { z } from "zod";

/**
 * What people agree to. TERMS_VERSION is the date of the terms and privacy pages in force: change it, with the pages,
 * when something changes in a way people should be asked about again. Everyone is then asked once more.
 */
export const TERMS_VERSION = "2026-12-25";

/** The youngest someone can be to use Gadaboo. */
export const MIN_AGE = 16;

/** The version of the pages the person was shown. A date, so a web app newer than the API can still record one. */
export const termsVersion = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** POST /me/agreement: they said they are old enough and agree to the terms. */
export const agreementBody = z.object({ version: termsVersion, oldEnough: z.literal(true) });
export type AgreementBody = z.input<typeof agreementBody>;

/** What deleting an account did (DELETE /me). */
export interface DeletedAccount {
  /** Trips deleted, since nobody else was on them. */
  deleted: string[];
  /** Trips that carry on without them. */
  left: string[];
  /** Of those, the ones that have a new owner. */
  passedOn: { tripId: string; to: string }[];
}
