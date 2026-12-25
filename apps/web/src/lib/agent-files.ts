import { acceptAttribute, AGENT_UPLOAD } from "@gadaboo/contracts";
import { isResizable, prepareUploads } from "./image-resize";

/** A photo or PDF waiting to go with the next message. */
export interface DraftFile {
  id: string;
  file: File;
  kind: "image" | "pdf";
  /** A photo's preview; whoever drops the file lets go of it with `forgetFiles`. */
  url: string | null;
}

export const FILE_ACCEPT = acceptAttribute(AGENT_UPLOAD.accept);
const MB = 1024 * 1024;

export const FILE_PROBLEM = {
  type: "Only photos and PDFs can be added.",
  count: `You can add up to ${AGENT_UPLOAD.maxFiles} files per message.`,
  total: `Files can be up to ${AGENT_UPLOAD.maxTotalBytes / MB} MB together.`,
  size: (name: string) => `${name} is over ${AGENT_UPLOAD.maxBytes / MB} MB.`,
};

const kindOf = (file: File): DraftFile["kind"] | null =>
  file.type === "application/pdf" || (!file.type && /\.pdf$/i.test(file.name)) ? "pdf" : isResizable(file) && !/gif$/i.test(file.type) ? "image" : null;

/** "48 KB", "2.3 MB". */
export const fileSize = (bytes: number) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

let made = 0;

/** Adds files to the ones waiting. What can't go is left out, and `problem` says why. Photos are made smaller first. */
export async function addFiles(
  current: readonly DraftFile[],
  incoming: Iterable<File>,
  prepare: (files: Iterable<File>) => Promise<File[]> = prepareUploads,
): Promise<{ files: DraftFile[]; problem: string | null }> {
  const files = [...current];
  let problem: string | null = null;
  let total = files.reduce((sum, f) => sum + f.file.size, 0);
  for (const original of incoming) {
    const kind = kindOf(original);
    if (!kind) {
      problem = FILE_PROBLEM.type;
      continue;
    }
    if (files.length >= AGENT_UPLOAD.maxFiles) {
      problem = FILE_PROBLEM.count;
      break;
    }
    const file = kind === "image" ? ((await prepare([original]))[0] ?? original) : original;
    if (file.size > AGENT_UPLOAD.maxBytes) {
      problem = FILE_PROBLEM.size(original.name);
      continue;
    }
    if (total + file.size > AGENT_UPLOAD.maxTotalBytes) {
      problem = FILE_PROBLEM.total;
      continue;
    }
    total += file.size;
    files.push({ id: `file-${++made}`, file, kind, url: kind === "image" && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null });
  }
  return { files, problem };
}

/** Lets go of the previews of files that are no longer shown. */
export function forgetFiles(files: readonly DraftFile[]) {
  for (const { url } of files) if (url) URL.revokeObjectURL(url);
}
