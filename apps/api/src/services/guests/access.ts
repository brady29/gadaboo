import { GUEST_TRIP_LIMIT } from "@gadaboo/contracts";
import type { AuthUser } from "../../auth";
import type { Config } from "../../config";
import { AppError } from "../../errors";
import type { Repositories } from "../../repositories";

/**
 * What a guest (spec feature 2) can't do without an account. Guests can plan, edit, vote and ask the agent on their
 * own trips; inviting, calendar feeds, the inbox email address, Telegram, Instagram and sharing answer 403
 * `sign_up_needed`, and the web opens the sign-up sheet on that code. A route says so where it is declared, with
 * `config: { needsAccount: true }` (checked in app.ts), or calls `requireAccount` in its handler.
 */

export const SIGN_UP_MESSAGE = "Sign up to keep this trip and do that. It takes a minute, and everything you planned comes with you.";

export const signUpNeeded = (message = SIGN_UP_MESSAGE) => new AppError(403, "sign_up_needed", message);

/** Throws `sign_up_needed` for a guest; for routes that decide inside the handler. */
export function requireAccount(user: AuthUser, message?: string): void {
  if (user.guest) throw signUpNeeded(message);
}

/** A guest may own GUEST_TRIP_LIMIT trips; the next needs an account. */
export async function checkGuestTripLimit(repos: Pick<Repositories, "guests">, user: AuthUser): Promise<void> {
  if (!user.guest) return;
  if ((await repos.guests.ownedTrips(user.id)) >= GUEST_TRIP_LIMIT) {
    throw signUpNeeded(`Guests can plan ${GUEST_TRIP_LIMIT} trips. Sign up to plan more; your trips come with you.`);
  }
}

/** POST /auth/guest is open: GUESTS=on, or unset outside production, or unset in production with Turnstile set up. */
export function guestsOpen(config: Pick<Config, "GUESTS" | "NODE_ENV" | "TURNSTILE_SECRET">): boolean {
  if (config.GUESTS) return config.GUESTS === "on";
  return config.NODE_ENV !== "production" || Boolean(config.TURNSTILE_SECRET);
}
