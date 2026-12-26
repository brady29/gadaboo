import { roleSchema, type Role } from "@gadaboo/contracts";
import type { FastifyRequest } from "fastify";
import type { AuthUser } from "./auth";
import { badRequest } from "./errors";
import type { Guards } from "./services/guards";

/** The kinds of thing a guard can look up, each with a guard of the same name. */
export const RESOURCES = ["trip", "route", "stop", "activity", "leg", "area", "hotel"] as const;
export type Resource = (typeof RESOURCES)[number];

/** Where the guarded id is read. Default "params.id". */
export type From = `params.${string}` | `query.${string}` | `body.${string}`;

/** Keys a form of `Access` may not have, so a declaration can't name a second check that would be skipped. */
type Without<K extends string> = { [P in K]?: never };

/** Who may call a route, declared in its config. Name one thing to check: the first guard, when a route has two. */
export type Access =
  | "public" // no sign-in: webhooks and token links prove themselves
  | "user" // signed in: the caller's own things, or public look-ups
  | ({ [R in Resource]: { [K in R]: Role } & Without<Exclude<Resource, R> | "own"> }[Resource] & { from?: From })
  | ({ own: string } & Without<Resource | "from">); // signed in, and the handler or its service checks by its own rule, named here

/** What a guard found: the Trip the id belongs to, and the caller's role on it. */
export interface Granted {
  tripId: string;
  routeId?: string;
  /** Null for a Leg home, which has no Stop. */
  stopId?: string | null;
  role: Role;
}

/** One route the app has, and what it declares. */
export interface RouteEntry {
  method: string;
  url: string;
  access: Access | undefined;
}

/** Whether `access` is exactly one of the forms of `Access`. */
function isAccess(access: unknown): access is Access {
  if (access === "public" || access === "user") return true;
  if (typeof access !== "object" || access === null) return false;
  const { from, ...named } = access as Record<string, unknown>;
  const [first, ...more] = Object.entries(named);
  if (!first || more.length) return false;
  const [key, value] = first;
  if (key === "own") return !("from" in access) && typeof value === "string" && value.trim() !== "";
  if (!(RESOURCES as readonly string[]).includes(key) || !roleSchema.safeParse(value).success) return false;
  return !("from" in access) || (typeof from === "string" && /^(params|query|body)\.\w+$/.test(from));
}

/** Refuses a declaration that isn't one of the forms, for code the type didn't check. `route` is its method and URL. */
export function checkDeclared(access: unknown, route: string): asserts access is Access {
  if (!isAccess(access)) throw new Error(`${route} declares access that is not public, user, one guard with a role, or own with a name`);
}

/** The id at `from`. The request isn't parsed yet, so it can be missing or anything at all. */
function idAt(from: From, req: FastifyRequest): string {
  const dot = from.indexOf(".");
  const place = from.slice(0, dot) as "params" | "query" | "body";
  const name = from.slice(dot + 1);
  const id = (req[place] as Record<string, unknown> | null | undefined)?.[name];
  // The shape ctx.parse gives for a missing field.
  if (typeof id !== "string" || !id) throw badRequest("Invalid request", { formErrors: [], fieldErrors: { [name]: ["Required"] } });
  return id;
}

/** Runs what `access` declares for this request. The guard's answer, or null for public, user and own. */
export async function checkAccess(
  access: Access,
  req: FastifyRequest,
  guards: Guards,
  user: (req: FastifyRequest) => AuthUser,
): Promise<Granted | null> {
  if (access === "public") return null;
  const caller = user(req);
  if (access === "user" || "own" in access) return null;
  const declared: Partial<Record<Resource, Role>> & { from?: From } = access;
  for (const resource of RESOURCES) {
    const minimum = declared[resource];
    if (minimum) return guards[resource](caller, idAt(declared.from ?? "params.id", req), minimum);
  }
  throw new Error("This route's access names nothing to check");
}
