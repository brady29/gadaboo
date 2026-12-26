import type { FastifyRequest } from "fastify";

/** The body as it came. `ctx.routeEdits.apply` checks it, after the role. */
export const sent = <T>(req: FastifyRequest) => (req.body ?? {}) as T;
