import { z } from "zod";
import { MB, type UploadRuleView } from "./uploads";

/** Trip documents: tickets, visas and confirmations kept with the trip, each seen only by the people chosen. */
export const DOCUMENT_KINDS = ["ticket", "booking", "insurance", "passport", "visa", "other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  ticket: "Ticket",
  booking: "Booking confirmation",
  insurance: "Insurance",
  passport: "Passport",
  visa: "Visa or entry form",
  other: "Something else",
};

/** Passports and visas start as private; the rest starts as the group's. */
export const startsPrivate = (kind: DocumentKind): boolean => kind === "passport" || kind === "visa";

/** One file at a time, 10 MB. */
export const DOCUMENT_UPLOAD: UploadRuleView = { accept: ["jpeg", "png", "webp", "pdf"], maxFiles: 1, maxBytes: 10 * MB };

export const MAX_DOCUMENTS = 100;
/** Over all of one person's trips, and for someone without an account. */
export const MAX_DOCUMENTS_EACH = 200;
export const MAX_DOCUMENTS_GUEST = 20;

const viewers = z.array(z.string().min(1).max(64)).max(50);

/** The form fields that come with the file. `viewers` is a JSON list of member ids. */
export const documentFields = z.object({
  title: z.string().trim().min(1).max(120),
  kind: z.enum(DOCUMENT_KINDS).default("other"),
  /** "everyone" on the trip, or "named": the person who added it and the members in `viewers`. */
  visibility: z.enum(["everyone", "named"]).optional(),
  viewers: z
    .string()
    .max(4000)
    .transform((s, ctx) => {
      try {
        return JSON.parse(s) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "viewers has to be a JSON list" });
        return z.NEVER;
      }
    })
    .pipe(viewers)
    .optional(),
});

export const documentPatch = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  kind: z.enum(DOCUMENT_KINDS).optional(),
  visibility: z.enum(["everyone", "named"]).optional(),
  viewers: viewers.optional(),
});
export type DocumentPatch = z.input<typeof documentPatch>;

export interface DocumentView {
  id: string;
  title: string;
  kind: DocumentKind;
  /** GET /files/:fileId answers with a short-lived address to open it at. */
  fileId: string;
  contentType: string;
  bytes: number;
  visibility: "everyone" | "named";
  /** Who else can see it, for the person who added it; empty for anyone else. */
  viewers: string[];
  addedBy: { id: string; name: string };
  mine: boolean;
  canDelete: boolean;
  createdAt: string;
}

export interface DocumentsView {
  tripId: string;
  members: { id: string; name: string }[];
  documents: DocumentView[];
  /** Null when documents can be added; otherwise why not, in a sentence. */
  off: string | null;
}
