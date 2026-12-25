"use client";

import { acceptAttribute, DOCUMENT_KIND_LABEL, DOCUMENT_KINDS, DOCUMENT_UPLOAD, startsPrivate, type DocumentKind, type DocumentsView, type DocumentView } from "@gadaboo/contracts";
import { shortDate } from "@gadaboo/rules";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { useConfirm } from "@/components/confirm";
import { BoardHeader, BoardStat, RequireAuth } from "@/components/shell";
import { useToast } from "@/components/toast";
import { ActionMenu, Button, ErrorNote, Input, Label, Select, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { resizeImage } from "@/lib/image-resize";
import { useTrip } from "@/lib/queries";
import { errorText, openFile, useDocuments } from "@/lib/trip-kit";

type Ops = ReturnType<typeof useDocuments>;
type Seen = { visibility: "everyone" | "named"; viewers: string[] };

const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const fileKind = (contentType: string) => (contentType === "application/pdf" ? "PDF" : "Picture");

/** Who can open it: the whole trip, or only you and the people ticked. */
function WhoSees({ id, value, members, me, onChange }: { id: string; value: Seen; members: DocumentsView["members"]; me: string | undefined; onChange: (v: Seen) => void }) {
  const others = members.filter((m) => m.id !== me);
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-semibold text-ink-soft">Who can see it</legend>
      <label className="flex min-h-8 items-center gap-2 text-sm">
        <input type="radio" name={`${id}-seen`} checked={value.visibility === "everyone"} onChange={() => onChange({ ...value, visibility: "everyone" })} />
        Everyone on the trip
      </label>
      <label className="flex min-h-8 items-center gap-2 text-sm">
        <input type="radio" name={`${id}-seen`} checked={value.visibility === "named"} onChange={() => onChange({ ...value, visibility: "named" })} />
        {others.length ? "Only me and the people I tick" : "Only me"}
      </label>
      {value.visibility === "named" && others.length ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 pl-6">
          {others.map((m) => (
            <label key={m.id} className="flex min-h-8 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.viewers.includes(m.id)}
                onChange={(e) => onChange({ ...value, viewers: e.target.checked ? [...value.viewers, m.id] : value.viewers.filter((v) => v !== m.id) })}
              />
              {m.name}
            </label>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}

function AddDocument({ view, me, ops }: { view: DocumentsView; me: string | undefined; ops: Ops }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<DocumentKind>("ticket");
  // Until someone picks who sees it, it follows the kind: passports and visas start private.
  const [picked, setPicked] = useState<Seen | null>(null);
  const seen = picked ?? { visibility: startsPrivate(kind) ? "named" : "everyone", viewers: [] };
  const input = useRef<HTMLInputElement>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !title.trim()) return;
    const form = new FormData();
    form.set("title", title.trim());
    form.set("kind", kind);
    form.set("visibility", seen.visibility);
    if (seen.visibility === "named") form.set("viewers", JSON.stringify(seen.viewers));
    form.set("file", await resizeImage(file));
    ops.add.mutate(form, {
      onSuccess: () => {
        toast("Document added", "ok");
        setFile(null);
        setTitle("");
        setPicked(null);
        if (input.current) input.current.value = "";
      },
    });
  };
  return (
    <form className="space-y-4" onSubmit={(e) => void submit(e)} data-testid="add-document">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <Label htmlFor="doc-file">File (JPEG, PNG, WebP or PDF, up to 10 MB)</Label>
          <input
            id="doc-file"
            ref={input}
            type="file"
            accept={acceptAttribute(DOCUMENT_UPLOAD.accept)}
            className="block w-full text-sm text-ink-soft file:mr-3 file:h-10 file:rounded-lg file:border file:border-solid file:border-line file:bg-card file:px-3.5 file:text-sm file:font-semibold file:text-ink"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              if (f && !title.trim()) setTitle(f.name.replace(/\.[^.]+$/, "").slice(0, 120));
            }}
          />
        </div>
        <div className="min-w-0">
          <Label htmlFor="doc-title">Name</Label>
          <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Train to Busan" />
        </div>
        <div className="min-w-0">
          <Label htmlFor="doc-kind">What it is</Label>
          <Select id="doc-kind" className="w-full" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
            {DOCUMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {DOCUMENT_KIND_LABEL[k]}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <WhoSees id="new" value={seen} members={view.members} me={me} onChange={setPicked} />
      {ops.add.error ? <ErrorNote error={ops.add.error} /> : null}
      <Button type="submit" variant="primary" disabled={!file || !title.trim() || ops.add.isPending}>
        {ops.add.isPending ? "Uploading…" : "Add document"}
      </Button>
    </form>
  );
}

function DocumentRow({ doc, view, me, ops }: { doc: DocumentView; view: DocumentsView; me: string | undefined; ops: Ops }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<(Seen & { title: string }) | null>(null);
  const name = (id: string) => view.members.find((m) => m.id === id)?.name ?? "someone";
  const seenBy =
    doc.visibility === "everyone" ? "Everyone on the trip" : doc.mine ? (doc.viewers.length ? `You and ${doc.viewers.map(name).join(", ")}` : "Only you") : `Shared with you by ${doc.addedBy.name}`;
  const remove = async () => {
    const yes = await confirm({ title: `Delete "${doc.title}"?`, body: "The file is deleted for everyone who could see it. This can't be undone.", confirmLabel: "Delete", danger: true });
    if (yes) ops.remove.mutate(doc.id, { onSuccess: () => toast("Deleted", "ok"), onError: (e) => toast(errorText(e), "error") });
  };
  return (
    <li className="py-3" data-testid="document" data-visibility={doc.visibility}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-medium">{doc.title}</div>
          <div className="mt-0.5 text-xs text-ink-soft">
            {DOCUMENT_KIND_LABEL[doc.kind]} · {fileKind(doc.contentType)}, {size(doc.bytes)} · {shortDate(doc.createdAt.slice(0, 10))}
          </div>
          <div className="mt-0.5 text-xs text-ink-soft" data-testid="document-seen-by">
            {seenBy}
            {doc.visibility === "everyone" && !doc.mine ? ` · added by ${doc.addedBy.name}` : ""}
          </div>
        </div>
        <Button size="sm" onClick={() => void openFile(doc.fileId).catch((e) => toast(errorText(e), "error"))} aria-label={`Open ${doc.title}`}>
          Open
        </Button>
        <ActionMenu
          label={`More for ${doc.title}`}
          actions={[
            ...(doc.mine ? [{ label: "Change", onSelect: () => setEditing({ title: doc.title, visibility: doc.visibility, viewers: doc.viewers }) }] : []),
            ...(doc.canDelete ? [{ label: "Delete", danger: true, onSelect: () => void remove() }] : []),
          ]}
        />
      </div>
      {editing ? (
        <form
          className="mt-3 space-y-3 rounded-xl bg-paper p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const body = { title: editing.title.trim(), visibility: editing.visibility, viewers: editing.visibility === "named" ? editing.viewers : [] };
            ops.patch.mutate({ id: doc.id, body }, { onSuccess: () => setEditing(null), onError: (err) => toast(errorText(err), "error") });
          }}
        >
          <div>
            <Label htmlFor={`doc-${doc.id}`}>Name</Label>
            <Input id={`doc-${doc.id}`} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} maxLength={120} />
          </div>
          <WhoSees id={doc.id} value={editing} members={view.members} me={me} onChange={(v) => setEditing({ ...editing, ...v })} />
          <div className="flex gap-2">
            <Button size="sm" type="submit" variant="primary" disabled={!editing.title.trim() || ops.patch.isPending}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

function Documents({ tripId }: { tripId: string }) {
  const { me } = useAuth();
  const trip = useTrip(tripId);
  const ops = useDocuments(tripId);
  const view = ops.query.data;
  return (
    <>
      <BoardHeader title="Documents" doc={["Documents", trip.data?.trip.name]} width="max-w-3xl" meta={view ? <BoardStat label="You can see" value={view.documents.length} /> : null} />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:px-6">
        {ops.query.isPending ? <Spinner /> : null}
        {ops.query.error ? <ErrorNote error={ops.query.error} /> : null}
        {view ? (
          <>
            <section className="ticket p-4 sm:p-5" aria-label="The documents">
              {view.documents.length ? (
                <ul className="divide-y divide-line">
                  {view.documents.map((d) => (
                    <DocumentRow key={d.id} doc={d} view={view} me={me?.id} ops={ops} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-soft">No documents yet. Keep tickets, confirmations and visas here, so they&apos;re with the trip when you need them.</p>
              )}
              <p className="mt-3 text-xs text-ink-faint">You choose who sees each one. Files are stored privately and open at an address that stops working after a few minutes. Yours are deleted if you leave the trip.</p>
            </section>
            <section className="ticket p-4 sm:p-5" aria-label="Add a document">
              <h2 className="mb-3 text-sm font-semibold">Add a document</h2>
              {view.off ? (
                <p className="text-sm text-ink-soft" data-testid="documents-off">
                  {view.off}
                </p>
              ) : (
                <AddDocument view={view} me={me?.id} ops={ops} />
              )}
            </section>
          </>
        ) : null}
      </main>
    </>
  );
}

export default function DocumentsPage() {
  const { tripId } = useParams<{ tripId: string }>();
  return (
    <RequireAuth>
      <Documents tripId={tripId} />
    </RequireAuth>
  );
}
