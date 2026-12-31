import { randomUUID } from "node:crypto";
import { documentFields, documentPatch, hasRole, MAX_DOCUMENTS, MAX_DOCUMENTS_EACH, MAX_DOCUMENTS_GUEST, startsPrivate, type DocumentsView, type DocumentView, type Role } from "@gadaboo/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import type { AuthUser } from "../auth";
import { AppError, badRequest, forbidden, notFound } from "../errors";
import { newId, nowIso } from "../ids";
import type { StoredDocument } from "../repositories/documents";
import { cleanImage, multipartScope, readUploads, uploadBodyLimit, UPLOAD_RULES } from "../services/uploads";

const idParams = z.object({ id: z.string().min(1) });
const OFF = "Keeping documents needs file storage, which isn't set up on this server.";

/**
 * Trip documents: tickets, visas and confirmations. Any member can add one and choose who sees it: everyone on the
 * trip, or only the people named. To anyone else, owners included, it doesn't exist (the queries leave it out and
 * answer 404). The file itself is an Upload in private storage, opened through GET /files/:id, which checks the same.
 */
export function documentRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos } = ctx;

  const toView = (d: StoredDocument, user: AuthUser, role: Role): DocumentView => {
    const mine = d.createdBy === user.id;
    return {
      id: d.id,
      title: d.title,
      kind: d.kind,
      fileId: d.fileId,
      contentType: d.contentType,
      bytes: d.bytes,
      visibility: d.visibility,
      viewers: d.viewers,
      addedBy: { id: d.createdBy, name: d.addedByName ?? "Someone who left" },
      mine,
      // An owner can clear up what everyone sees; a document kept for named people is its owner's alone.
      canDelete: mine || (d.visibility === "everyone" && hasRole(role, "owner")),
      createdAt: d.createdAt,
    };
  };

  async function guardDocument(user: AuthUser, id: string) {
    const found = user.isDemo ? null : await repos.documents.get(id, user.id);
    if (!found) throw notFound("Document");
    return found;
  }

  const tell = (tripId: string, visibility: string) => {
    // A document for named people says nothing to the rest, not even that it changed. One that everyone saw and is now
    // private only says that the list changed: never which, or who did it.
    if (visibility === "everyone") ctx.notify(tripId, { kind: "documents" }, "");
  };

  app.get("/trips/:id/documents", { config: { access: { trip: "viewer" } } }, async (req): Promise<DocumentsView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    if (user.isDemo) return { tripId: id, members: [], documents: [], off: "The demo doesn't keep documents." };
    const [members, documents] = await Promise.all([repos.trips.members(id), repos.documents.list(id, user.id)]);
    return {
      tripId: id,
      members: members.map((m) => ({ id: m.id, name: m.name })),
      documents: documents.map((d) => toView(d, user, role)),
      off: ctx.files ? null : OFF,
    };
  });

  multipartScope(app, (scope) => {
    scope.post(
      "/trips/:id/documents",
      { bodyLimit: uploadBodyLimit(UPLOAD_RULES.documents), config: { access: { trip: "viewer" }, demoMessage: "The demo doesn't keep documents" } },
      async (req, reply): Promise<DocumentView> => {
        const user = ctx.user(req);
        const { id } = ctx.parse(idParams, req.params);
        const { role } = ctx.granted(req);
        if (!ctx.files) throw new AppError(503, "unavailable", OFF);
        const { files, fields } = await readUploads(req, UPLOAD_RULES.documents);
        const file = files[0];
        if (!file) throw new AppError(400, "file_rejected", "Choose a file to keep.");
        const body = ctx.parse(documentFields, Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim() !== "")));
        if ((await repos.documents.count(id)) >= MAX_DOCUMENTS) throw badRequest(`A trip keeps up to ${MAX_DOCUMENTS} documents`);
        const most = user.guest ? MAX_DOCUMENTS_GUEST : MAX_DOCUMENTS_EACH;
        if ((await repos.documents.countMine(user.id)) >= most) throw badRequest(`You can keep up to ${most} documents over all your trips. Delete one first.`);
        // Photos lose their location and camera details, as every photo Gadaboo keeps does.
        const kept = file.kind === "pdf" ? { bytes: file.bytes, contentType: "application/pdf", ext: "pdf" } : await cleanImage(file.bytes).then((c) => ({ bytes: c.bytes, contentType: c.mimeType, ext: "jpg" }));
        const visibility = body.visibility ?? (startsPrivate(body.kind) ? "named" : "everyone");
        // The record comes first: from the moment the file exists, /files/:id knows it is a document.
        const fileId = randomUUID();
        const documentId = newId("dc");
        const created = await repos.documents.create(id, {
          id: documentId,
          title: body.title,
          kind: body.kind,
          fileId,
          contentType: kept.contentType,
          bytes: kept.bytes.length,
          visibility,
          createdBy: user.id,
          createdAt: nowIso(),
        });
        if (!created) throw notFound("Trip");
        try {
          await ctx.files.save({ id: fileId, tripId: id, by: user.id, ...kept });
          if (visibility === "named") await repos.documents.setViewers(documentId, (body.viewers ?? []).filter((v) => v !== user.id));
        } catch (error) {
          // The file first, as when it is deleted; if that fails too the record stays, so the file is still private.
          await ctx.files.remove(fileId);
          await repos.documents.remove(documentId).catch(() => {});
          throw error;
        }
        tell(id, visibility);
        reply.status(201);
        return toView((await guardDocument(user, documentId)).document, user, role);
      },
    );
  });

  /** Rename it, or change who sees it: only the person who added it. */
  app.patch("/documents/:id", { config: { access: { own: "who may see the document" } } }, async (req): Promise<DocumentView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { document, tripId, role } = await guardDocument(user, id);
    if (document.createdBy !== user.id) throw forbidden("Only the person who added it can change it");
    const body = ctx.parse(documentPatch, req.body);
    // Only what was sent is written: a rename that crosses with "only me" must not open it to everyone again.
    const { title, kind, visibility } = body;
    if (title || kind || visibility) await repos.documents.update(id, { ...(title ? { title } : {}), ...(kind ? { kind } : {}), ...(visibility ? { visibility } : {}) });
    if (visibility === "everyone") await repos.documents.setViewers(id, []);
    else if (body.viewers) await repos.documents.setViewers(id, body.viewers.filter((v) => v !== user.id));
    const after = (await guardDocument(user, id)).document;
    tell(tripId, document.visibility === "everyone" ? "everyone" : after.visibility);
    return toView(after, user, role);
  });

  app.delete("/documents/:id", { config: { access: { own: "who may see the document" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { document, tripId, role } = await guardDocument(user, id);
    if (!toView(document, user, role).canDelete) throw forbidden("Only the person who added it, or an owner, can delete it");
    // The file first: without its record nothing would say who may open it.
    await ctx.files?.remove(document.fileId);
    await repos.documents.remove(id);
    tell(tripId, document.visibility);
    reply.status(204);
  });
}
