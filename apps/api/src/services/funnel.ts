import type { FastifyRequest } from "fastify";
import type { FunnelStep } from "@gadaboo/contracts";
import type { Repositories } from "../repositories";

/** Do Not Track or Global Privacy Control: a browser that asks not to be counted isn't. */
export const askedNotToCount = (req: Pick<FastifyRequest, "headers">): boolean => req.headers.dnt === "1" || req.headers["sec-gpc"] === "1";

/** Adds one to today's count for a step. It never fails the request it is part of. */
export async function countStep(repos: Pick<Repositories, "funnel">, req: Pick<FastifyRequest, "headers" | "log">, step: FunnelStep): Promise<void> {
  if (askedNotToCount(req)) return;
  try {
    await repos.funnel.add(new Date().toISOString().slice(0, 10), step);
  } catch (err) {
    req.log.warn({ err: String(err), step }, "funnel: step not counted");
  }
}
