import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DocumentsView, DocumentView, FileUrl } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crew, send, TRIP, type Signed } from "./crew-kit";
import { startHarness, type Harness } from "./harness";
import { gif, jpeg, pdf } from "./upload-kit";

let h: Harness;
let dir: string;
let c: Awaited<ReturnType<typeof crew>>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "gadaboo-documents-"));
  h = await startHarness({ env: { UPLOADS_DIR: dir } });
  c = await crew(h, "Documents");
});
afterAll(async () => {
  await h?.close();
  rmSync(dir, { recursive: true, force: true });
});

const url = `/trips/${TRIP}/documents`;
const titles = async (who: Signed) => (await who.api.get<DocumentsView>(url)).body.documents.map((d) => d.title).sort();
async function add(who: Signed, fields: Record<string, string>, file: { data: Buffer; filename: string; type: string } = { data: pdf(1), filename: "a.pdf", type: "application/pdf" }) {
  return send(h, who, url, [...Object.entries(fields).map(([name, value]) => ({ name, value })), { name: "file", ...file }]) as Promise<{ status: number; body: DocumentView; text: string }>;
}
const kept = () => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length : 0);

describe("trip documents", () => {
  let ticket: DocumentView;
  let passport: DocumentView;
  let visa: DocumentView;

  it("a booking starts as everyone's, a passport as its owner's alone", async () => {
    const a = await add(c.viewer, { title: "Museum tickets", kind: "ticket" });
    expect(a.status, a.text).toBe(201);
    ticket = a.body;
    expect(ticket).toMatchObject({ visibility: "everyone", mine: true, contentType: "application/pdf", viewers: [] });
    passport = (await add(c.viewer, { title: "My passport", kind: "passport" }, { data: await jpeg({ exif: true }), filename: "p.jpg", type: "image/jpeg" })).body;
    expect(passport).toMatchObject({ visibility: "named", viewers: [], contentType: "image/jpeg" });
    expect(kept()).toBe(2);
  });

  it("a document for named members shows to them only, and its list of names only to whoever added it", async () => {
    const res = await add(c.viewer, { title: "Visa letter", kind: "visa", visibility: "named", viewers: JSON.stringify([c.friend.id, c.outsider.id]) });
    visa = res.body;
    // Someone who isn't on the trip can't be named.
    expect(visa.viewers).toEqual([c.friend.id]);
    expect(await titles(c.viewer)).toEqual(["Museum tickets", "My passport", "Visa letter"]);
    expect(await titles(c.friend)).toEqual(["Museum tickets", "Visa letter"]);
    expect(await titles(c.owner)).toEqual(["Museum tickets"]);
    expect(await titles(c.editor)).toEqual(["Museum tickets"]);
    const seen = (await c.friend.api.get<DocumentsView>(url)).body.documents.find((d) => d.id === visa.id)!;
    expect(seen).toMatchObject({ viewers: [], mine: false, canDelete: false });
  });

  it("opens through a short-lived address, for the people it is for and nobody else", async () => {
    const opened = await c.friend.api.get<FileUrl>(`/files/${visa.fileId}`);
    expect(opened.status).toBe(200);
    const path = new URL(opened.body.url).pathname + new URL(opened.body.url).search;
    const raw = await h.app.inject({ method: "GET", url: path });
    expect(raw.statusCode).toBe(200);
    expect(raw.headers["content-type"]).toBe("application/pdf");
    expect((await h.app.inject({ method: "GET", url: path.replace(/sig=[^&]+/, "sig=wrong") })).statusCode).toBe(403);
    for (const who of [c.owner, c.editor, c.outsider]) {
      expect((await who.api.get(`/files/${visa.fileId}`)).status).toBe(404);
      expect((await who.api.get(`/files/${passport.fileId}`)).status).toBe(404);
      expect((await who.api.patch(`/documents/${visa.id}`, { visibility: "everyone" })).status).toBe(404);
      expect((await who.api.del(`/documents/${visa.id}`)).status).toBe(404);
    }
    expect((await c.friend.api.get(`/files/${passport.fileId}`)).status).toBe(404);
    expect((await c.outsider.api.get(url)).status).toBe(404);
    expect((await c.outsider.api.get(`/files/${ticket.fileId}`)).status).toBe(404);
    expect((await c.owner.api.get(`/files/${ticket.fileId}`)).status).toBe(200);
    expect((await h.app.inject({ method: "GET", url: `/files/${ticket.fileId}` })).statusCode).toBe(401);
  });

  it("never opens in the demo, even one for everyone", async () => {
    expect((await c.demo.get<DocumentsView>(url)).body).toMatchObject({ documents: [], members: [] });
    expect((await c.demo.get(`/files/${ticket.fileId}`)).status).toBe(404);
  });

  it("only the person who added it changes who sees it", async () => {
    expect((await c.friend.api.patch(`/documents/${visa.id}`, { viewers: [] })).status).toBe(403);
    expect((await c.owner.api.patch(`/documents/${ticket.id}`, { title: "Mine now" })).status).toBe(403);
    const narrowed = await c.viewer.api.patch<DocumentView>(`/documents/${visa.id}`, { viewers: [c.editor.id] });
    expect(narrowed.body.viewers).toEqual([c.editor.id]);
    expect((await c.friend.api.get(`/files/${visa.fileId}`)).status).toBe(404);
    expect((await c.editor.api.get(`/files/${visa.fileId}`)).status).toBe(200);
    // Everyone and back again: the old names don't return.
    await c.viewer.api.patch(`/documents/${visa.id}`, { visibility: "everyone" });
    expect(await titles(c.owner)).toContain("Visa letter");
    const back = await c.viewer.api.patch<DocumentView>(`/documents/${visa.id}`, { visibility: "named" });
    expect(back.body.viewers).toEqual([]);
    expect((await c.editor.api.get(`/files/${visa.fileId}`)).status).toBe(404);
  });

  it("tells the others nothing about a document for named people, and never who added one", async () => {
    const heard: string[] = [];
    const stop = h.live.connect(TRIP, { id: "listener", name: "Listener" }, { write: (chunk) => heard.push(chunk), end: () => undefined }, { silent: true });
    heard.length = 0;
    const hidden = (await add(c.friend, { title: "Quiet", kind: "passport" })).body;
    await c.friend.api.patch(`/documents/${hidden.id}`, { title: "Still quiet", viewers: [c.viewer.id] });
    await c.friend.api.del(`/documents/${hidden.id}`);
    expect(heard).toEqual([]);
    const shared = (await add(c.friend, { title: "Loud", kind: "ticket" })).body;
    await c.friend.api.del(`/documents/${shared.id}`);
    stop();
    expect(heard).toHaveLength(2);
    expect(heard.join()).not.toContain(c.friend.id);
  });

  it("refuses other kinds of file, and what a form can't say", async () => {
    expect((await add(c.viewer, { title: "Cat" }, { data: gif(), filename: "c.gif", type: "image/gif" })).status).toBe(415);
    expect((await add(c.viewer, { kind: "ticket" })).status).toBe(400);
    expect((await add(c.viewer, { title: "x", viewers: "not json" })).status).toBe(400);
    expect((await add(c.outsider, { title: "x" })).status).toBe(404);
    expect(kept()).toBe(3);
  });

  it("an owner can delete what everyone sees; the file goes too", async () => {
    expect((await c.friend.api.del(`/documents/${ticket.id}`)).status).toBe(403);
    expect((await c.owner.api.del(`/documents/${ticket.id}`)).status).toBe(204);
    expect(kept()).toBe(2);
    expect((await c.viewer.api.get(`/files/${ticket.fileId}`)).status).toBe(404);
  });

  it("someone who leaves takes their private documents along, and can open nothing", async () => {
    const shared = (await add(c.viewer, { title: "Hotel", kind: "booking" })).body;
    const forViewer = (await add(c.friend, { title: "For the viewer", kind: "visa", visibility: "named", viewers: JSON.stringify([c.viewer.id]) })).body;
    expect((await c.viewer.api.get(`/files/${forViewer.fileId}`)).status).toBe(200);
    expect((await c.owner.api.del(`/trips/${TRIP}/members/${c.viewer.id}`)).status).toBe(200);
    expect(kept()).toBe(2);
    expect(await titles(c.owner)).toEqual(["Hotel"]);
    for (const id of [shared.fileId, forViewer.fileId, visa.fileId]) expect((await c.viewer.api.get(`/files/${id}`)).status).toBe(404);
    expect((await h.db.query("MATCH (:User {id: $id})-[s:CAN_SEE]->() RETURN s.userId AS id", { id: c.viewer.id })).length).toBe(0);
  });

  it("deleting the trip deletes them all", async () => {
    expect((await c.owner.api.del(`/trips/${TRIP}`)).status).toBe(204);
    expect(kept()).toBe(0);
    expect(await h.db.query("MATCH (d:TripDocument) RETURN d.id AS id")).toEqual([]);
  });
});
