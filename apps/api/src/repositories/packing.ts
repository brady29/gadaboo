import type { PackingItemView, Role } from "@gadaboo/contracts";
import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";
import { num, str } from "./util";

/** (:PackingItem)-[:FOR]->(:Trip). `ownerId` is null on the shared list and the member's id on a private one. */
export interface PackingProps {
  id: string;
  label: string;
  quantity: number | null;
  ownerId: string | null;
  bringer: string | null;
  packed: boolean;
  createdBy: string;
  createdAt: string;
}

const toView = (p: Record<string, unknown>): PackingItemView => ({
  id: String(p.id),
  label: String(p.label ?? ""),
  quantity: p.quantity == null ? null : num(p.quantity),
  list: p.ownerId ? "mine" : "shared",
  bringer: str(p.bringer),
  packed: p.packed === true,
  createdAt: String(p.createdAt ?? ""),
});

/** Every read takes the caller's id, and the query itself leaves other people's private items out. */
export function packingRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  return {
    async list(tripId: string, userId: string): Promise<PackingItemView[]> {
      return (await db.query<{ i: Record<string, unknown> }>(q("packing/list"), { tripId, userId }, read)).map((r) => toView(r.i));
    },
    async get(id: string, userId: string): Promise<{ item: PackingItemView; tripId: string; role: Role | null } | null> {
      const [row] = await db.query<{ i: Record<string, unknown>; tripId: string; role: Role | null }>(q("packing/get"), { id, userId }, read);
      return row ? { item: toView(row.i), tripId: String(row.tripId), role: row.role ?? null } : null;
    },
    async count(tripId: string, ownerId: string | null): Promise<number> {
      return num((await db.query<{ n: unknown }>(q("packing/count"), { tripId, ownerId }, read))[0]?.n);
    },
    async create(tripId: string, props: PackingProps): Promise<PackingItemView | null> {
      const [row] = await db.query<{ i: Record<string, unknown> }>(q("packing/create"), { tripId, props });
      return row ? toView(row.i) : null;
    },
    async update(id: string, props: Partial<PackingProps>): Promise<PackingItemView | null> {
      const [row] = await db.query<{ i: Record<string, unknown> }>(q("packing/update"), { id, props });
      return row ? toView(row.i) : null;
    },
    async remove(id: string): Promise<void> {
      await db.query(q("packing/delete"), { id });
    },
    async leave(tripId: string, userId: string): Promise<void> {
      await db.query(q("packing/leave"), { tripId, userId });
    },
  };
}
