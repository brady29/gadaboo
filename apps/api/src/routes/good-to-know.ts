import type { GoodToKnowCountry, GoodToKnowView, PlaceRatingView } from "@gadaboo/contracts";
import { adapterCountries, hoursFromHome } from "@gadaboo/rules";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { notFound } from "../errors";
import { buildRouteView } from "../services/route-view";

const idParams = z.object({ id: z.string().min(1) });

/** Facts about where the route goes (seed/country-facts.json), and Google's rating of a place when it is set up. */
export function goodToKnowRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos } = ctx;

  app.get("/routes/:id/good-to-know", { config: { access: { route: "viewer" } } }, async (req): Promise<GoodToKnowView> => {
    const { id } = ctx.parse(idParams, req.params);
    const { role, tripId } = ctx.granted(req);
    const [stored, home] = await Promise.all([repos.routes.load(id), repos.trips.home(tripId)]);
    if (!stored) throw notFound("Route");
    const homePlugs = home?.iso ? ctx.countries.facts(home.iso).plugs : [];
    const countries = new Map<string, GoodToKnowCountry>();
    for (const s of buildRouteView(stored, role).stops) {
      let c = countries.get(s.country.iso);
      if (!c) {
        const facts = ctx.countries.facts(s.country.iso);
        const known = homePlugs.length > 0 && facts.plugs.length > 0;
        c = { iso: s.country.iso, name: s.country.name, ...facts, fromHome: [], needsAdapter: known ? adapterCountries({ countries: [{ name: s.country.name, plugs: facts.plugs }], homePlugs }).length > 0 : null };
        countries.set(s.country.iso, c);
      }
      const ahead = hoursFromHome(home?.tz, s.city.tz, s.arrive);
      if (ahead !== null && !c.fromHome.includes(ahead)) c.fromHome.push(ahead);
    }
    return { countries: [...countries.values()], homeCity: home?.name ?? null, ...ctx.countries.source };
  });

  // The day's lookups are shared by everyone, so nobody gets them all. Counted in this process: a rough share is enough,
  // and nothing about who looked what up is stored.
  const looked = { day: "", by: new Map<string, number>() };
  function mayLookUp(user: { id: string; guest?: boolean }): boolean {
    const day = new Date().toISOString().slice(0, 10);
    if (looked.day !== day) Object.assign(looked, { day, by: new Map<string, number>() });
    const n = (looked.by.get(user.id) ?? 0) + 1;
    looked.by.set(user.id, n);
    return n <= (user.guest ? 5 : 30);
  }

  app.get("/activities/:id/rating", { config: { access: { activity: "viewer" } } }, async (req, reply): Promise<PlaceRatingView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { tripId } = ctx.granted(req);
    // Never kept: not here, not by the browser.
    reply.header("cache-control", "no-store");
    // Anyone on the internet can be the demo, and each lookup costs money.
    if (!ctx.ratings.on || user.isDemo) return { status: "off", place: null };
    const activity = await repos.activities.get(tripId, user.id, id);
    if (!activity) throw notFound("Activity");
    if (!mayLookUp(user)) return { status: "busy", place: null };
    return ctx.ratings.lookup({ title: activity.mapsQuery || activity.title, cityName: activity.cityName, lat: activity.lat, lon: activity.lon });
  });
}
