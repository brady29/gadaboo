import { PAY_KINDS, type PayDetail } from "@gadaboo/rules";
import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";
import { str } from "./util";

/**
 * The private half of a profile, on the User node: passports, the currency estimates are shown in, and how to be paid
 * back. No query that lists a trip's members returns any of it.
 */
export interface Profile {
  passports: string[];
  displayCurrency: string | null;
  pay: PayDetail[];
}

function list(json: unknown): unknown[] {
  try {
    const parsed: unknown = JSON.parse(String(json ?? "[]"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const payDetails = (json: unknown) =>
  list(json).flatMap((d): PayDetail[] => {
    const { kind, value } = (d ?? {}) as Partial<PayDetail>;
    return kind && PAY_KINDS.includes(kind) && typeof value === "string" ? [{ kind, value }] : [];
  });

export function profilesRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  return {
    async get(userId: string): Promise<Profile> {
      const [row] = await db.query<{ passports: unknown; displayCurrency: unknown; pay: unknown }>(q("users/profile"), { id: userId }, read);
      return {
        passports: list(row?.passports).filter((p): p is string => typeof p === "string" && /^[A-Z]{2}$/.test(p)),
        displayCurrency: str(row?.displayCurrency),
        pay: payDetails(row?.pay),
      };
    },
    async set(userId: string, patch: Partial<Profile>): Promise<void> {
      const props: Record<string, unknown> = {};
      if (patch.passports) props.passportsJson = patch.passports.length ? JSON.stringify(patch.passports) : null;
      if (patch.displayCurrency !== undefined) props.displayCurrency = patch.displayCurrency;
      if (patch.pay) props.payJson = patch.pay.length ? JSON.stringify(patch.pay) : null;
      if (Object.keys(props).length) await db.query(q("users/profile-set"), { id: userId, props });
    },
    async payFor(tripId: string, ids: string[]): Promise<{ personId: string; details: PayDetail[] }[]> {
      if (!ids.length) return [];
      const rows = await db.query<{ id: string; pay: unknown }>(q("users/pay-many"), { tripId, ids }, read);
      return rows.map((r) => ({ personId: String(r.id), details: payDetails(r.pay) })).filter((p) => p.details.length);
    },
  };
}
