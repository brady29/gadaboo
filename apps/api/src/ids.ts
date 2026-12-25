import { createHash, randomBytes } from "node:crypto";

/** Short, URL-safe, prefixed ids: "rt_3kV9x0aQ1b2c". */
export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

/** An id worked out from what it is for: the same parts always give the same one. */
export const idFrom = (prefix: string, ...parts: string[]) =>
  `${prefix}_${createHash("sha256").update(JSON.stringify(parts)).digest("base64url").slice(0, 24)}`;

/** Unguessable invite tokens. */
export const newToken = () => randomBytes(18).toString("base64url");

export const nowIso = () => new Date().toISOString();
