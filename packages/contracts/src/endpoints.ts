import type { AssistantProposalResult } from "./assistant";
import type { CalendarFeedBody, CalendarFeedLink, CalendarFeedStatus } from "./calendar";
import type { ActivityFacets, ActivityPage, ActivityPageQuery } from "./catalogue";
import type { ChangeSetUndoResult } from "./changes";
import type { ChatProposalResult, ChatUnread } from "./chat";
import type { BookingOffersResult, CheckoutBody, CheckoutResult, TripBookingRecords } from "./checkout";
import type { ClimateResponse } from "./climate";
import type { AuthConfig, AuthToken, City, Comment, CompareResult, LibraryActivity, Me, PathResult, PlaceLookupResult, RouteView, StopLibrary, TripDetail, TripListItem } from "./dto";
import type { ExpenseBody, ExpensePatchBody, ExpenseView, FxRatesView, GuestBody, LedgerPerson, LedgerSettingsBody, LedgerView, MergeGuestBody, SettlementBody } from "./expenses";
import type { AddSavedResult, ExploreQuery, ExploreResponse, SavedResponse } from "./explore";
import type { Area, CreateAreaBody, CreateHotelBody, GraphJSON, GraphQuery, Hotel, Hub, HubKind, LegPrivate, PatchHotelBody } from "./explorer";
import type { FlightPriceHistory, TripFlightPrices } from "./flights";
import type { ClaimBody, ClaimResult, GuestSignInBody } from "./guests";
import type { AdminGuidesView, GuideBody, GuidePatchBody, GuideReportBody, GuideReviewBody, GuideView, TripGuidesView, WikivoyageCity, WriteUpResult } from "./guide";
import type { InboxResult } from "./inbox";
import type { MediaResponse } from "./media";
import type { NotificationsView, PushUnsubscribeBody } from "./notify";
import type { SuggestionsRequest, SuggestionsResponse } from "./recommend";
import type { CommentBody, CreateActivityBody, CreateRouteBody, DevLoginBody, PatchActivityBody, PlaceBody, UpdateMeBody, VoteBody } from "./schemas";
import type { SearchRequest, SearchResponse } from "./search";
import type { SeedBody, SeedIdeasBody, SeedIdeasResult, SeedResult } from "./seed";
import type { TripSetupStatus } from "./setup";
import type { CopyShareBody, CopyShareResult, ShareSettingsBody, ShareState, ShareStatus } from "./share";
import type { AreaStay, HotelSuggestionsResponse, StayCellsResponse } from "./stay";
import type { MemberTaste, TasteInput, TastePairs, TasteView } from "./taste";
import type { TodosView } from "./todos";
import type { WatchBody, WatchState } from "./watch";

/**
 * Every endpoint the web calls, named once with its path and types. The web's `call` (apps/web/src/lib/call.ts) builds
 * the request from an entry and types its answer, so a call site never spells a path. An API test checks that each
 * entry is a route.
 */

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * What an endpoint takes and answers. `body` is what its schema takes in, and `answer` is what its handler returns
 * (`void` for a 204, `Blob` for a file). `body` is `FormData` for files sent as a form. Write `query?` when every key
 * in it may be left out.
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
  auth: {
    config: endpoint<{ answer: AuthConfig }>()("GET", "/auth/config"),
    devLogin: endpoint<{ body: DevLoginBody; answer: AuthToken }>()("POST", "/auth/dev-login"),
    demo: endpoint<{ answer: AuthToken }>()("POST", "/auth/demo"),
    guest: endpoint<{ body: GuestSignInBody; answer: AuthToken }>()("POST", "/auth/guest"),
    claim: endpoint<{ body: ClaimBody; answer: ClaimResult }>()("POST", "/auth/claim"),
    me: endpoint<{ answer: Me }>()("GET", "/me"),
    /** null when the account is gone. */
    updateMe: endpoint<{ body: UpdateMeBody; answer: Me | null }>()("PATCH", "/me"),
  },
  trips: {
    list: endpoint<{ answer: TripListItem[] }>()("GET", "/trips"),
    get: endpoint<{ answer: TripDetail }>()("GET", "/trips/:id"),
    createRoute: endpoint<{ body: CreateRouteBody; answer: RouteView }>()("POST", "/trips/:id/routes"),
    compare: endpoint<{ query: { a: string; b: string }; answer: CompareResult }>()("GET", "/compare"),
    setup: endpoint<{ answer: TripSetupStatus }>()("GET", "/trips/:id/setup"),
  },
  routes: {
    get: endpoint<{ answer: RouteView }>()("GET", "/routes/:id"),
    library: endpoint<{ answer: StopLibrary[] }>()("GET", "/routes/:id/library"),
  },
  shares: {
    get: endpoint<{ answer: ShareState }>()("GET", "/routes/:id/share"),
    save: endpoint<{ body: ShareSettingsBody; answer: ShareStatus }>()("POST", "/routes/:id/share"),
    revoke: endpoint<{ answer: void }>()("DELETE", "/routes/:id/share"),
    copy: endpoint<{ body: CopyShareBody; answer: CopyShareResult }>()("POST", "/shares/:slug/copy"),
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
  map: {
    explore: endpoint<{ query: ExploreQuery; answer: ExploreResponse }>()("GET", "/trips/:id/explore"),
    saved: endpoint<{ answer: SavedResponse }>()("GET", "/me/saved"),
    save: endpoint<{ answer: { id: string; saved: true; savedAt: string | null } }>()("PUT", "/activities/:id/save"),
    unsave: endpoint<{ answer: { id: string; saved: false } }>()("DELETE", "/activities/:id/save"),
    addSaved: endpoint<{ answer: AddSavedResult }>()("POST", "/trips/:id/saved/:activityId"),
  },
  explorer: {
    graph: endpoint<{ query?: GraphQuery; answer: GraphJSON }>()("GET", "/trips/:id/graph"),
    neighbours: endpoint<{ query?: { limit?: number }; answer: GraphJSON }>()("GET", "/trips/:id/graph/nodes/:nodeId/neighbours"),
    hubs: endpoint<{ query: { q: string; limit: number; city?: string; kind?: HubKind }; answer: Hub[] }>()("GET", "/hubs"),
    legPrivate: endpoint<{ answer: LegPrivate }>()("GET", "/legs/:id/private"),
    areas: endpoint<{ query: { tripId: string }; answer: Area[] }>()("GET", "/cities/:code/areas"),
    createArea: endpoint<{ body: CreateAreaBody; answer: Area }>()("POST", "/areas"),
    voteArea: endpoint<{ body: VoteBody; answer: Area }>()("PUT", "/areas/:id/vote"),
    hotels: endpoint<{ query?: { city?: string }; answer: Hotel[] }>()("GET", "/trips/:id/hotels"),
    createHotel: endpoint<{ body: CreateHotelBody; answer: Hotel }>()("POST", "/hotels"),
    updateHotel: endpoint<{ body: PatchHotelBody; answer: Hotel }>()("PATCH", "/hotels/:id"),
    removeHotel: endpoint<{ answer: void }>()("DELETE", "/hotels/:id"),
    voteHotel: endpoint<{ body: VoteBody; answer: Hotel }>()("PUT", "/hotels/:id/vote"),
  },
  stay: {
    area: endpoint<{ answer: AreaStay }>()("GET", "/areas/:id/stay"),
    /** `bbox` is minLon,minLat,maxLon,maxLat. */
    cells: endpoint<{ query: { bbox: string; limit: number }; answer: StayCellsResponse }>()("GET", "/trips/:id/stay/cells"),
    hotelSuggestions: endpoint<{ query?: { limit?: number }; answer: HotelSuggestionsResponse }>()("GET", "/areas/:id/hotel-suggestions"),
  },
  media: {
    /** `ids` is up to 20 Idea ids with commas between them. */
    forIdeas: endpoint<{ query: { ids: string }; answer: MediaResponse }>()("GET", "/trips/:id/media"),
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
  calendar: {
    get: endpoint<{ answer: CalendarFeedStatus }>()("GET", "/trips/:id/calendar"),
    create: endpoint<{ body: CalendarFeedBody; answer: CalendarFeedLink }>()("POST", "/trips/:id/calendar"),
    remove: endpoint<{ answer: void }>()("DELETE", "/trips/:id/calendar"),
  },
  notify: {
    pushRemove: endpoint<{ body: PushUnsubscribeBody; answer: NotificationsView }>()("DELETE", "/me/push-subscriptions"),
  },
  assistant: {
    applyProposal: endpoint<{ answer: AssistantProposalResult }>()("POST", "/trips/:id/assistant/proposals/:proposalId/apply"),
    dismissProposal: endpoint<{ answer: AssistantProposalResult }>()("POST", "/trips/:id/assistant/proposals/:proposalId/dismiss"),
  },
  chat: {
    unread: endpoint<{ answer: ChatUnread }>()("GET", "/trips/:id/chat/unread"),
    applyProposal: endpoint<{ answer: ChatProposalResult }>()("POST", "/messages/:id/proposals/:proposalId/apply"),
    dismissProposal: endpoint<{ answer: ChatProposalResult }>()("POST", "/messages/:id/proposals/:proposalId/dismiss"),
  },
  changesets: {
    undo: endpoint<{ answer: ChangeSetUndoResult }>()("POST", "/changesets/:id/undo"),
  },
  guides: {
    forTrip: endpoint<{ query?: { city?: string }; answer: TripGuidesView }>()("GET", "/trips/:id/guides"),
    create: endpoint<{ body: GuideBody; answer: GuideView }>()("POST", "/trips/:id/guides"),
    writeUp: endpoint<{ answer: WriteUpResult }>()("POST", "/trips/:id/guides/write-up"),
    get: endpoint<{ answer: GuideView }>()("GET", "/guides/:id"),
    update: endpoint<{ body: GuidePatchBody; answer: GuideView }>()("PATCH", "/guides/:id"),
    remove: endpoint<{ answer: void }>()("DELETE", "/guides/:id"),
    report: endpoint<{ body: GuideReportBody; answer: { reported: boolean } }>()("POST", "/guides/:id/report"),
    admin: endpoint<{ answer: AdminGuidesView }>()("GET", "/admin/guides"),
    review: endpoint<{ body: GuideReviewBody; answer: GuideView }>()("POST", "/admin/guides/:id/review"),
    wikivoyage: endpoint<{ answer: WikivoyageCity }>()("GET", "/cities/:code/wikivoyage"),
  },
  bookingCheckout: {
    activityOffers: endpoint<{ query?: { people?: number; date?: string }; answer: BookingOffersResult }>()("GET", "/activities/:id/offers"),
    stayOffers: endpoint<{ query?: { people?: number }; answer: BookingOffersResult }>()("GET", "/stops/:id/stays/:hotelId/offers"),
    checkout: endpoint<{ body: CheckoutBody; answer: CheckoutResult }>()("POST", "/bookings/checkout"),
    records: endpoint<{ answer: TripBookingRecords }>()("GET", "/trips/:id/booking-records"),
  },
  flights: {
    trip: endpoint<{ answer: TripFlightPrices }>()("GET", "/trips/:id/flight-prices"),
    leg: endpoint<{ answer: FlightPriceHistory }>()("GET", "/legs/:id/flight-prices"),
  },
  watches: {
    leg: endpoint<{ answer: WatchState }>()("GET", "/legs/:id/watch"),
    setLeg: endpoint<{ body: WatchBody; answer: WatchState }>()("PUT", "/legs/:id/watch"),
    removeLeg: endpoint<{ answer: WatchState }>()("DELETE", "/legs/:id/watch"),
    area: endpoint<{ answer: WatchState }>()("GET", "/areas/:id/watch"),
    setArea: endpoint<{ body: WatchBody; answer: WatchState }>()("PUT", "/areas/:id/watch"),
    removeArea: endpoint<{ answer: WatchState }>()("DELETE", "/areas/:id/watch"),
  },
  taste: {
    mine: endpoint<{ answer: TasteView }>()("GET", "/me/taste"),
    save: endpoint<{ body: TasteInput; answer: TasteView }>()("PUT", "/me/taste"),
    pairs: endpoint<{ answer: TastePairs }>()("GET", "/me/taste/pairs"),
    trip: endpoint<{ answer: MemberTaste[] }>()("GET", "/trips/:id/tastes"),
  },
  seed: {
    /** A link or text as JSON, or one photo or PDF as a form. */
    read: endpoint<{ body: SeedBody | FormData; answer: SeedResult }>()("POST", "/seed"),
    ideas: endpoint<{ body: SeedIdeasBody; answer: SeedIdeasResult }>()("POST", "/trips/:id/seed"),
  },
  expenses: {
    fx: endpoint<{ answer: FxRatesView }>()("GET", "/fx"),
    ledger: endpoint<{ answer: LedgerView }>()("GET", "/trips/:id/expenses"),
    create: endpoint<{ body: ExpenseBody; answer: ExpenseView }>()("POST", "/trips/:id/expenses"),
    update: endpoint<{ body: ExpensePatchBody; answer: ExpenseView }>()("PATCH", "/expenses/:id"),
    settle: endpoint<{ body: SettlementBody; answer: ExpenseView }>()("POST", "/trips/:id/settlements"),
    setCurrency: endpoint<{ body: LedgerSettingsBody; answer: LedgerView }>()("PUT", "/trips/:id/ledger"),
    addGuest: endpoint<{ body: GuestBody; answer: LedgerPerson }>()("POST", "/trips/:id/ledger/guests"),
    removeGuest: endpoint<{ answer: void }>()("DELETE", "/trips/:id/ledger/guests/:guestId"),
    mergeGuest: endpoint<{ body: MergeGuestBody; answer: LedgerView }>()("POST", "/trips/:id/ledger/merge"),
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
