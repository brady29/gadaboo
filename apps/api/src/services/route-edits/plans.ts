import type { AppContext } from "../../app";
import { badRequest } from "../../errors";
import type { Write, Written } from "./index";

/**
 * Writes to the Ideas planned at a Stop. The role, the Idea's Trip and the schema are checked before any of these run
 * (`index.ts`). Both can be repeated safely, so they take no version and leave the Route's version as it is.
 */
export function createPlanWrites({ repos }: Pick<AppContext, "repos">) {
  return {
    /** Plans an Idea at a Stop. A field that is absent or undefined keeps its stored value, and null clears it. */
    async plan({ stopId, activityId, body }: Write<"plan">): Promise<Written> {
      const when = {
        ...(body?.day !== undefined ? { day: body.day } : {}),
        ...(body?.startTime !== undefined ? { startTime: body.startTime } : {}),
        ...(body?.durationMin !== undefined ? { durationMin: body.durationMin } : {}),
      };
      if (!(await repos.routes.plan(stopId, activityId, when))) {
        throw badRequest("That activity is in a different city from this stop");
      }
      return { saved: true };
    },

    async unplan({ stopId, activityId }: Write<"unplan">): Promise<Written> {
      await repos.routes.unplan(stopId, activityId);
      return { saved: true };
    },
  };
}
