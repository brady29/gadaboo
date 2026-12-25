import { HANDY_KINDS, type HandyItem, type HandyKind, type Role } from "@gadaboo/contracts";
import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";
import { str } from "./util";

/**
 * "Keep at hand": (:HandyNote)-[:FOR]->(:Trip). Its own label on purpose: nothing that shares, copies or describes a
 * trip (shares, the assistant, MCP, exports) reads it, and nothing but routes/handy.ts should.
 */
export interface HandyProps {
  id: string;
  kind: HandyKind;
  label: string | null;
  value: string;
  secret: string | null;
  stopId: string | null;
  createdBy: string;
  createdAt: string;
}

export function handyRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  return {
    async list(tripId: string): Promise<HandyItem[]> {
      const rows = await db.query<{ n: Record<string, unknown>; stopName: unknown }>(q("handy/list"), { tripId }, read);
      return rows.map(({ n, stopName }) => ({
        id: String(n.id),
        kind: HANDY_KINDS.includes(n.kind as HandyKind) ? (n.kind as HandyKind) : "note",
        label: str(n.label),
        value: String(n.value ?? ""),
        secret: str(n.secret),
        stopId: stopName ? str(n.stopId) : null,
        stopName: str(stopName),
        createdAt: String(n.createdAt ?? ""),
      }));
    },
    async role(id: string, userId: string): Promise<{ tripId: string; role: Role | null } | null> {
      const [row] = await db.query<{ tripId: string; role: Role | null }>(q("handy/get"), { id, userId }, read);
      return row ? { tripId: String(row.tripId), role: row.role ?? null } : null;
    },
    async create(tripId: string, props: HandyProps): Promise<boolean> {
      return (await db.query(q("handy/create"), { tripId, props })).length > 0;
    },
    async update(id: string, props: Partial<HandyProps>): Promise<void> {
      await db.query(q("handy/update"), { id, props });
    },
    async remove(id: string): Promise<void> {
      await db.query(q("handy/delete"), { id });
    },
  };
}
