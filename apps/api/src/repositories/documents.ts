import { DOCUMENT_KINDS, type DocumentKind, type Role } from "@gadaboo/contracts";
import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";
import { num, str } from "./util";

/** (:TripDocument)-[:FOR]->(:Trip), with (:User)-[:CAN_SEE]-> from each person named on it. The file is an Upload. */
export interface DocumentProps {
  id: string;
  title: string;
  kind: DocumentKind;
  fileId: string;
  contentType: string;
  bytes: number;
  visibility: "everyone" | "named";
  createdBy: string;
  createdAt: string;
}

export interface StoredDocument extends DocumentProps {
  addedByName: string | null;
  /** Who is named on it; empty unless the caller added it. */
  viewers: string[];
}

type Row = { d: Record<string, unknown>; addedByName: unknown; viewers: unknown };

const toDocument = ({ d, addedByName, viewers }: Row): StoredDocument => ({
  id: String(d.id),
  title: String(d.title ?? ""),
  kind: DOCUMENT_KINDS.includes(d.kind as DocumentKind) ? (d.kind as DocumentKind) : "other",
  fileId: String(d.fileId),
  contentType: String(d.contentType ?? ""),
  bytes: num(d.bytes),
  visibility: d.visibility === "everyone" ? "everyone" : "named",
  createdBy: String(d.createdBy ?? ""),
  createdAt: String(d.createdAt ?? ""),
  addedByName: str(addedByName),
  viewers: Array.isArray(viewers) ? viewers.map(String) : [],
});

/** Every read takes the caller's id: the queries return only what that person may see. */
export function documentsRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  return {
    async list(tripId: string, userId: string): Promise<StoredDocument[]> {
      return (await db.query<Row>(q("documents/list"), { tripId, userId }, read)).map(toDocument);
    },
    async get(id: string, userId: string): Promise<{ document: StoredDocument; tripId: string; role: Role } | null> {
      const [row] = await db.query<Row & { tripId: string; role: Role }>(q("documents/get"), { id, userId }, read);
      return row ? { document: toDocument(row), tripId: String(row.tripId), role: row.role } : null;
    },
    /** null: the file isn't a document's. Otherwise whether this person may open it. */
    async fileAccess(fileId: string, userId: string): Promise<boolean | null> {
      const [row] = await db.query<{ allowed: unknown }>(q("documents/file-access"), { fileId, userId }, read);
      return row ? row.allowed === true : null;
    },
    async count(tripId: string): Promise<number> {
      return num((await db.query<{ n: unknown }>(q("documents/count"), { tripId }, read))[0]?.n);
    },
    async countMine(userId: string): Promise<number> {
      return num((await db.query<{ n: unknown }>(q("documents/count-mine"), { userId }, read))[0]?.n);
    },
    async create(tripId: string, props: DocumentProps): Promise<boolean> {
      return (await db.query(q("documents/create"), { tripId, props })).length > 0;
    },
    async update(id: string, props: Partial<Pick<DocumentProps, "title" | "kind" | "visibility">>): Promise<void> {
      await db.query(q("documents/update"), { id, props });
    },
    /** Names exactly these members (whoever isn't on the trip is ignored). */
    async setViewers(id: string, viewers: string[]): Promise<void> {
      await db.query(q("documents/viewers-clear"), { id, keep: viewers });
      if (viewers.length) await db.query(q("documents/viewers-set"), { id, viewers });
    },
    async remove(id: string): Promise<void> {
      await db.query(q("documents/delete"), { id });
    },
    /** The files that will go with someone's documents when they leave, to delete before the records do. */
    async leaving(tripId: string, userId: string): Promise<string[]> {
      return (await db.query<{ fileId: string }>(q("documents/leaving"), { tripId, userId }, read)).map((r) => String(r.fileId));
    },
    /** Someone left: returns the files that went with their documents. */
    async leave(tripId: string, userId: string): Promise<string[]> {
      return (await db.query<{ fileId: string }>(q("documents/leave"), { tripId, userId })).map((r) => String(r.fileId));
    },
  };
}
