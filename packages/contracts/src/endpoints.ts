import type { ActivityFacets, ActivityPage, ActivityPageQuery } from "./catalogue";
import type { ClimateResponse } from "./climate";
import type { City, Comment, CompareResult, LibraryActivity, PathResult, PlaceLookupResult, RouteView, StopLibrary, TripDetail, TripListItem } from "./dto";
import type { InboxResult } from "./inbox";
import type { SuggestionsRequest, SuggestionsResponse } from "./recommend";
import type { CommentBody, CreateActivityBody, CreateRouteBody, PatchActivityBody, PlaceBody, VoteBody } from "./schemas";
import type { SearchRequest, SearchResponse } from "./search";
import type { TodosView } from "./todos";

/**
 * Every endpoint the web calls, named once with its path and types. The web's `call` (apps/web/src/lib/call.ts) builds
 * the request from an entry and types its answer, so a call site never spells a path. An API test checks that each
 * entry is a route.
 */

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * What an endpoint takes and answers. `body` is what its schema takes in, and `answer` is what its handler returns
 * (`void` for a 204). Write `query?` when every key in it may be left out.
 */
export interface EndpointTypes {
  query?: object;
  body?: unknown;
  answer: unknown;
}

/** One endpoint. `types` is never set: it only carries the types. */
export interface Endpoint<Path extends string = string, Types extends EndpointTypes = EndpointTypes> {
  readonly method: Method;
  readonly path: Path;
  readonly types?: Types;
}

/** The name of each `:name` in a path. */
type ParamNames<Path extends string> = Path extends `${string}:${infer Name}/${infer Rest}`
  ? Name | ParamNames<`/${Rest}`>
  : Path extends `${string}:${infer Name}`
    ? Name
    : never;

/** A string for each `:name` in the path. */
export type PathParams<Path extends string> = { [Name in ParamNames<Path>]: string };

export type AnswerOf<E extends Endpoint> = NonNullable<E["types"]>["answer"];

/**
 * Names an endpoint: `endpoint<{ answer: TripDetail }>()("GET", "/trips/:id")`. Two calls, so the path keeps its own
 * type. Without its types it won't compile: no path is accepted.
 */
export const endpoint =
  <Types extends EndpointTypes = never>() =>
  <Path extends string>(method: Method, path: [Types] extends [never] ? never : Path): Endpoint<Path, Types> => ({ method, path });

/** The path with every parameter and query value encoded. undefined and null query values are left out. */
export function pathOf<Path extends string>(path: Path, params: PathParams<Path>, query: object = {}): string {
  const values: Partial<Record<string, string>> = params;
  const filled = path.replace(/:(\w+)/g, (_match, name: string) => {
    const value = values[name];
    if (value === undefined || value === null) throw new Error(`No "${name}" for the path ${path}`);
    return encodeURIComponent(value);
  });
  const sent = Object.entries(query).filter(([, value]) => value !== undefined && value !== null);
  if (!sent.length) return filled;
  return `${filled}?${sent.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join("&")}`;
}

/** Grouped as the API's route files are, with each path written as its route writes it. */
export const endpoints = {
  trips: {
    list: endpoint<{ answer: TripListItem[] }>()("GET", "/trips"),
    get: endpoint<{ answer: TripDetail }>()("GET", "/trips/:id"),
    createRoute: endpoint<{ body: CreateRouteBody; answer: RouteView }>()("POST", "/trips/:id/routes"),
    compare: endpoint<{ query: { a: string; b: string }; answer: CompareResult }>()("GET", "/compare"),
  },
  routes: {
    get: endpoint<{ answer: RouteView }>()("GET", "/routes/:id"),
    library: endpoint<{ answer: StopLibrary[] }>()("GET", "/routes/:id/library"),
  },
  activities: {
    list: endpoint<{ answer: LibraryActivity[] }>()("GET", "/trips/:id/activities"),
    page: endpoint<{ query?: ActivityPageQuery; answer: ActivityPage }>()("GET", "/trips/:id/activities/page"),
    facets: endpoint<{ answer: ActivityFacets }>()("GET", "/trips/:id/activities/facets"),
    // These four answer the Idea read back after the write: null when it was deleted in between.
    create: endpoint<{ body: CreateActivityBody; answer: LibraryActivity | null }>()("POST", "/activities"),
    update: endpoint<{ body: PatchActivityBody; answer: LibraryActivity | null }>()("PATCH", "/activities/:id"),
    place: endpoint<{ body: PlaceBody; answer: LibraryActivity | null }>()("PATCH", "/activities/:id/place"),
    vote: endpoint<{ body: VoteBody; answer: LibraryActivity | null }>()("PUT", "/activities/:id/vote"),
    remove: endpoint<{ answer: void }>()("DELETE", "/activities/:id"),
    lookup: endpoint<{ answer: PlaceLookupResult }>()("POST", "/activities/:id/lookup"),
    comments: endpoint<{ answer: Comment[] }>()("GET", "/activities/:id/comments"),
    addComment: endpoint<{ body: CommentBody; answer: Comment[] }>()("POST", "/activities/:id/comments"),
  },
  search: {
    ideas: endpoint<{ query: SearchRequest; answer: SearchResponse }>()("GET", "/trips/:id/search"),
  },
  recommend: {
    forStop: endpoint<{ query?: SuggestionsRequest; answer: SuggestionsResponse }>()("GET", "/stops/:id/suggestions"),
  },
  todos: {
    list: endpoint<{ answer: TodosView }>()("GET", "/trips/:id/todos"),
  },
  inbox: {
    list: endpoint<{ answer: InboxResult }>()("GET", "/trips/:id/inbox"),
  },
  expenses: {
    remove: endpoint<{ answer: void }>()("DELETE", "/expenses/:id"),
  },
  climate: {
    /** `cities` is the city codes with commas between them. */
    get: endpoint<{ query: { cities: string }; answer: ClimateResponse }>()("GET", "/climate"),
  },
  meta: {
    cities: endpoint<{ query: { q: string; limit: number }; answer: City[] }>()("GET", "/cities"),
    path: endpoint<{ query: { from: string; to: string; by: string; railOnly: boolean }; answer: PathResult }>()("GET", "/paths"),
  },
} as const;

/** Every endpoint in the table, for a test that checks them all. */
export const allEndpoints = (): Endpoint[] => Object.values<Record<string, Endpoint>>(endpoints).flatMap((area) => Object.values(area));
