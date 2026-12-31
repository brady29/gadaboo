import type { MustDo } from "@gadaboo/rules";
import type { AssistantProposalResult, AssistantSettings, AssistantSettingsBody, AssistantThread } from "./assistant";
import type { CalendarFeedBody, CalendarFeedLink, CalendarFeedStatus } from "./calendar";
import type { CameraResult } from "./camera";
import type { ActivityFacets, ActivityPage, ActivityPageQuery } from "./catalogue";
import type { ChangeSetList, ChangeSetUndoResult } from "./changes";
import type { ChatEditBody, ChatMessage, ChatPage, ChatPostBody, ChatProposalResult, ChatReadResult, ChatSuggestBody, ChatTranscript, ChatUnread } from "./chat";
import type { BookingOffersResult, CheckoutBody, CheckoutResult, TripBookingRecords } from "./checkout";
import type { ClimateResponse } from "./climate";
import type { AgreementBody, DeletedAccount } from "./consent";
import type { DocumentPatch, DocumentsView, DocumentView } from "./documents";
import type { AuthConfig, AuthToken, City, Comment, CompareResult, Invite, InvitePreview, LibraryActivity, Me, Member, PathResult, PlaceLookupResult, RouteView, StopLibrary, TownResult, TripDetail, TripListItem, TripRef } from "./dto";
import type { MyPayDetails, PayDetailsBody, PayDetailsView, ReceiptReading, StatementReading } from "./expense-reading";
import type { ExpenseBody, ExpensePatchBody, ExpenseView, FxRatesView, GuestBody, LedgerPerson, LedgerSettingsBody, LedgerView, MergeGuestBody, SettlementBody } from "./expenses";
import type { AddSavedResult, ExploreQuery, ExploreResponse, SavedResponse } from "./explore";
import type { Area, BookingsResult, CreateAreaBody, CreateHotelBody, GraphJSON, GraphQuery, Hotel, Hub, HubKind, LegPrivate, PatchHotelBody, TravelMatrixResult, TravelOptionsQuery, TravelOptionsResult } from "./explorer";
import type { FlightPriceHistory, TripFlightPrices } from "./flights";
import type { FunnelView } from "./funnel";
import type { GoodToKnowView } from "./good-to-know";
import type { ClaimBody, ClaimResult, GuestSignInBody } from "./guests";
import type { AdminGuidesView, GuideBody, GuidePatchBody, GuideReportBody, GuideReviewBody, GuideView, TripGuidesView, WikivoyageCity, WriteUpResult } from "./guide";
import type { HandyBody, HandyView } from "./handy";
import type { AcceptBody, AssignHeldBody, InboxItem, InboxMessage, InboxResult, PasteBody, UserInboxResult } from "./inbox";
import type { InstagramStatus } from "./instagram";
import type { MediaResponse } from "./media";
import type { NearbyResponse } from "./nearby";
import type { NotificationSettingsBody, NotificationsView, PushPublicKey, PushRegisterBody, PushUnsubscribeBody } from "./notify";
import type { PackingCheckBody, PackingItemBody, PackingItemPatch, PackingItemView, PackingView } from "./packing";
import type { PlaceRatingView } from "./ratings";
import type { SuggestionsRequest, SuggestionsResponse } from "./recommend";
import type { ReminderSettingsBody, RemindersView } from "./reminders";
import type { CommentBody, DeleteMeBody, CreateActivityBody, CreateInviteBody, CreateRouteBody, CreateTownBody, CreateTripInput, DevLoginBody, PatchActivityBody, PatchTripBody, PlaceBody, Role, UpdateMeBody, VoteBody } from "./schemas";
import type { SearchRequest, SearchResponse } from "./search";
import type { SeedBody, SeedIdeasBody, SeedIdeasResult, SeedResult } from "./seed";
import type { TripSetupInput, TripSetupResult, TripSetupStatus } from "./setup";
import type { CopyShareBody, CopyShareResult, ShareSettingsBody, ShareState, ShareStatus } from "./share";
import type { AreaStay, HotelSuggestionsResponse, StayCellsResponse } from "./stay";
import type { MemberTaste, TasteInput, TastePairs, TasteView } from "./taste";
import type { TelegramMirrorBody, TelegramStatus } from "./telegram";
import type { TodoBody, TodoCheckBody, TodoPatchBody, TodosView, TodoView } from "./todos";
import type { FileUrl } from "./uploads";
import type { UsernameCheck } from "./username";
import type { AcceptInviteBody, BudgetLimitBody, BudgetLimitView, DayDraftBody, DayDraftQuery, DayDraftResult, DayDraftView, InviteIdea, PollAnswerBody, PollOptionBody, PollsView, RainSwapView, VoteDoneBody, VoteRemindBody, VoteRoundBody, VotesView } from "./votes";
import type { WatchBody, WatchState } from "./watch";

/**
 * Every endpoint the web or a Member action calls, named once with its path and types, apart from the ones listed
 * below. The web's `call` (apps/web/src/lib/call.ts) and the API's Member actions (`send` in
 * apps/api/src/services/members) build the request from an entry and type its answer, so their call sites never spell
 * a path. An API test checks that each entry is a route.
 *
 * Not in the table:
 * - Route writes. `requestFor` (route-write.ts) turns one into a request, and `sendRouteWrite` in the web's
 *   lib/route-save.ts sends it.
 * - The event streams. Their callers in the web give the path to `eventStream` (lib/event-stream.ts).
 * - The public reads the web's server draws pages from. The Data page gives its paths to `fetchPublic`
 *   (lib/public-api.ts), and lib/share-server.ts has the paths of shared trips.
 *
 * The Assistant and the MCP server spell their own paths and pass them to a Member's `read`, even for endpoints that
 * are in the table. When a path changes here, look for it there too.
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

export type TypesOf<E extends Endpoint> = NonNullable<E["types"]>;
export type AnswerOf<E extends Endpoint> = TypesOf<E>["answer"];

/** `params` when the path has parameters, and nothing when it has none. */
export type ParamsArg<Path extends string> = keyof PathParams<Path> extends never ? unknown : { params: PathParams<Path> };

type JsonGiven<E extends Endpoint> = ParamsArg<E["path"]> & Omit<TypesOf<E>, "answer">;
/**
 * What a JSON request to an endpoint needs: `params` when the path has parameters, and `query` and `body` as the
 * endpoint declares them. One flat object, so an error names the key. A form is left out of `body`.
 */
export type JsonArgs<E extends Endpoint> = { [Key in keyof JsonGiven<E>]: Key extends "body" ? Exclude<JsonGiven<E>[Key], FormData> : JsonGiven<E>[Key] };

/** The arguments may be left out only when no key in them is required. */
export type MayLeaveOut<Args> = Partial<Args> extends Args ? [args?: Args] : [args: Args];

/** The endpoint, or nothing at all when it answers a file, which isn't JSON. */
export type AnswersJson<E extends Endpoint> = [AnswerOf<E>] extends [Blob] ? never : E;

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
    username: endpoint<{ answer: UsernameCheck }>()("GET", "/usernames/:name"),
    agree: endpoint<{ body: AgreementBody; answer: Me }>()("POST", "/me/agreement"),
  },
  profile: {
    payDetails: endpoint<{ answer: MyPayDetails }>()("GET", "/me/pay-details"),
    savePayDetails: endpoint<{ body: PayDetailsBody; answer: MyPayDetails }>()("PUT", "/me/pay-details"),
    /** The passport countries the entry checks can be run for. */
    passports: endpoint<{ answer: { countries: string[] } }>()("GET", "/passports"),
    deleteAccount: endpoint<{ body: DeleteMeBody; answer: DeletedAccount }>()("DELETE", "/me"),
  },
  trips: {
    list: endpoint<{ answer: TripListItem[] }>()("GET", "/trips"),
    /** `missed` is the Missed must-dos. */
    create: endpoint<{ body: CreateTripInput; answer: { id: string; routeId: string; missed: MustDo[]; setup?: "ready" } }>()("POST", "/trips"),
    get: endpoint<{ answer: TripDetail }>()("GET", "/trips/:id"),
    /** null when the trip was deleted in between. */
    update: endpoint<{ body: PatchTripBody; answer: TripRef | null }>()("PATCH", "/trips/:id"),
    remove: endpoint<{ answer: void }>()("DELETE", "/trips/:id"),
    setMemberRole: endpoint<{ body: { role: Role }; answer: Member[] }>()("PUT", "/trips/:id/members/:userId"),
    /** Nobody is listed when the one removed is whoever asked. */
    removeMember: endpoint<{ answer: Member[] }>()("DELETE", "/trips/:id/members/:userId"),
    invite: endpoint<{ body: CreateInviteBody; answer: Invite }>()("POST", "/trips/:id/invites"),
    invitePreview: endpoint<{ answer: InvitePreview }>()("GET", "/invites/:token"),
    /** A few of the trip's Ideas, to vote on before signing up. */
    inviteIdeas: endpoint<{ answer: InviteIdea[] }>()("GET", "/invites/:token/ideas"),
    acceptInvite: endpoint<{ body?: AcceptInviteBody; answer: { tripId: string; role: Role } }>()("POST", "/invites/:token/accept"),
    createRoute: endpoint<{ body: CreateRouteBody; answer: RouteView }>()("POST", "/trips/:id/routes"),
    compare: endpoint<{ query: { a: string; b: string }; answer: CompareResult }>()("GET", "/compare"),
    setup: endpoint<{ answer: TripSetupStatus }>()("GET", "/trips/:id/setup"),
    runSetup: endpoint<{ body: { answers?: TripSetupInput; modelOnly?: boolean }; answer: TripSetupResult }>()("POST", "/trips/:id/setup"),
    countries: endpoint<{ query: { q: string }; answer: { iso: string; name: string; cities: number }[] }>()("GET", "/countries"),
  },
  routes: {
    get: endpoint<{ answer: RouteView }>()("GET", "/routes/:id"),
    library: endpoint<{ answer: StopLibrary[] }>()("GET", "/routes/:id/library"),
    remove: endpoint<{ answer: void }>()("DELETE", "/routes/:id"),
    exportText: endpoint<{ answer: Blob }>()("GET", "/routes/:id/export.txt"),
    exportCalendar: endpoint<{ answer: Blob }>()("GET", "/routes/:id/export.ics"),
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
    /** One city's Ideas. */
    inCity: endpoint<{ query: { tripId: string }; answer: LibraryActivity[] }>()("GET", "/cities/:code/activities"),
    // These four answer the Idea read back after the write: null when it was deleted in between.
    create: endpoint<{ body: CreateActivityBody; answer: LibraryActivity | null }>()("POST", "/activities"),
    update: endpoint<{ body: PatchActivityBody; answer: LibraryActivity | null }>()("PATCH", "/activities/:id"),
    place: endpoint<{ body: PlaceBody; answer: LibraryActivity | null }>()("PATCH", "/activities/:id/place"),
    vote: endpoint<{ body: VoteBody; answer: LibraryActivity | null }>()("PUT", "/activities/:id/vote"),
    remove: endpoint<{ answer: void }>()("DELETE", "/activities/:id"),
    lookup: endpoint<{ answer: PlaceLookupResult }>()("POST", "/activities/:id/lookup"),
    comments: endpoint<{ answer: Comment[] }>()("GET", "/activities/:id/comments"),
    addComment: endpoint<{ body: CommentBody; answer: Comment[] }>()("POST", "/activities/:id/comments"),
    rating: endpoint<{ answer: PlaceRatingView }>()("GET", "/activities/:id/rating"),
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
    create: endpoint<{ body: TodoBody; answer: TodoView }>()("POST", "/trips/:id/todos"),
    update: endpoint<{ body: TodoPatchBody; answer: TodoView }>()("PATCH", "/todos/:id"),
    check: endpoint<{ body: TodoCheckBody; answer: TodoView }>()("POST", "/todos/:id/check"),
    remove: endpoint<{ answer: void }>()("DELETE", "/todos/:id"),
  },
  inbox: {
    list: endpoint<{ answer: InboxResult }>()("GET", "/trips/:id/inbox"),
    message: endpoint<{ answer: InboxMessage }>()("GET", "/trips/:id/inbox/messages/:messageId"),
    paste: endpoint<{ body: PasteBody; answer: InboxItem[] }>()("POST", "/trips/:id/inbox"),
    upload: endpoint<{ body: FormData; answer: InboxItem[] }>()("POST", "/trips/:id/inbox/upload"),
    newAddress: endpoint<{ answer: { address: string | null } }>()("POST", "/trips/:id/inbox/address"),
    accept: endpoint<{ body?: AcceptBody; answer: InboxItem }>()("POST", "/inbox/:id/accept"),
    dismiss: endpoint<{ answer: InboxItem }>()("POST", "/inbox/:id/dismiss"),
    lookup: endpoint<{ answer: InboxItem }>()("POST", "/inbox/:id/lookup"),
    undo: endpoint<{ answer: InboxItem }>()("POST", "/inbox/:id/undo"),
    mine: endpoint<{ answer: UserInboxResult }>()("GET", "/me/inbox"),
    assign: endpoint<{ body: AssignHeldBody; answer: InboxItem[] }>()("POST", "/me/inbox/:id/assign"),
    dismissHeld: endpoint<{ answer: void }>()("POST", "/me/inbox/:id/dismiss"),
  },
  telegram: {
    get: endpoint<{ answer: TelegramStatus }>()("GET", "/trips/:id/telegram"),
    newCode: endpoint<{ answer: TelegramStatus }>()("POST", "/trips/:id/telegram/code"),
    unlink: endpoint<{ answer: TelegramStatus }>()("DELETE", "/trips/:id/telegram/chats/:chatId"),
  },
  instagram: {
    get: endpoint<{ answer: InstagramStatus }>()("GET", "/trips/:id/instagram"),
    newCode: endpoint<{ answer: InstagramStatus }>()("POST", "/trips/:id/instagram/code"),
    unlink: endpoint<{ answer: InstagramStatus }>()("DELETE", "/trips/:id/instagram/accounts/:igsid"),
  },
  calendar: {
    get: endpoint<{ answer: CalendarFeedStatus }>()("GET", "/trips/:id/calendar"),
    create: endpoint<{ body: CalendarFeedBody; answer: CalendarFeedLink }>()("POST", "/trips/:id/calendar"),
    remove: endpoint<{ answer: void }>()("DELETE", "/trips/:id/calendar"),
  },
  notify: {
    publicKey: endpoint<{ answer: PushPublicKey }>()("GET", "/push/public-key"),
    get: endpoint<{ answer: NotificationsView }>()("GET", "/me/notifications"),
    save: endpoint<{ body: NotificationSettingsBody; answer: NotificationsView }>()("PATCH", "/me/notifications"),
    test: endpoint<{ answer: { sent: number; failed: number; expired: number } }>()("POST", "/me/notifications/test"),
    pushAdd: endpoint<{ body: PushRegisterBody; answer: NotificationsView }>()("POST", "/me/push-subscriptions"),
    pushRemove: endpoint<{ body: PushUnsubscribeBody; answer: NotificationsView }>()("DELETE", "/me/push-subscriptions"),
  },
  assistant: {
    thread: endpoint<{ answer: AssistantThread }>()("GET", "/trips/:id/assistant"),
    clear: endpoint<{ answer: void }>()("DELETE", "/trips/:id/assistant"),
    saveSettings: endpoint<{ body: AssistantSettingsBody; answer: AssistantSettings }>()("PUT", "/trips/:id/assistant/settings"),
    applyProposal: endpoint<{ answer: AssistantProposalResult }>()("POST", "/trips/:id/assistant/proposals/:proposalId/apply"),
    dismissProposal: endpoint<{ answer: AssistantProposalResult }>()("POST", "/trips/:id/assistant/proposals/:proposalId/dismiss"),
  },
  chat: {
    unread: endpoint<{ answer: ChatUnread }>()("GET", "/trips/:id/chat/unread"),
    page: endpoint<{ query?: { before?: string }; answer: ChatPage }>()("GET", "/trips/:id/chat"),
    /** Words alone as JSON, or with photos as a form. */
    send: endpoint<{ body: ChatPostBody | FormData; answer: ChatMessage }>()("POST", "/trips/:id/chat"),
    transcribe: endpoint<{ body: FormData; answer: ChatTranscript }>()("POST", "/trips/:id/chat/transcribe"),
    markRead: endpoint<{ answer: ChatReadResult }>()("PUT", "/trips/:id/chat/read"),
    suggest: endpoint<{ body: ChatSuggestBody; answer: ChatMessage }>()("POST", "/trips/:id/chat/suggestions"),
    edit: endpoint<{ body: ChatEditBody; answer: ChatMessage }>()("PATCH", "/messages/:id"),
    remove: endpoint<{ answer: ChatMessage }>()("DELETE", "/messages/:id"),
    mirror: endpoint<{ body: TelegramMirrorBody; answer: { chatId: string; mirror: boolean } }>()("PUT", "/trips/:id/telegram/chats/:chatId/mirror"),
    applyProposal: endpoint<{ answer: ChatProposalResult }>()("POST", "/messages/:id/proposals/:proposalId/apply"),
    dismissProposal: endpoint<{ answer: ChatProposalResult }>()("POST", "/messages/:id/proposals/:proposalId/dismiss"),
  },
  changesets: {
    list: endpoint<{ query?: { limit?: number }; answer: ChangeSetList }>()("GET", "/trips/:id/changesets"),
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
  bookings: {
    /** Without a `routeId`, the Current route's. */
    list: endpoint<{ query?: { routeId?: string }; answer: BookingsResult }>()("GET", "/trips/:id/bookings"),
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
    csv: endpoint<{ answer: Blob }>()("GET", "/trips/:id/expenses.csv"),
    fx: endpoint<{ answer: FxRatesView }>()("GET", "/fx"),
    /** How to pay the people the caller owes. */
    payDetails: endpoint<{ answer: PayDetailsView }>()("GET", "/trips/:id/pay-details"),
    readStatement: endpoint<{ body: FormData; answer: StatementReading }>()("POST", "/trips/:id/expenses/read-statement"),
    readReceipt: endpoint<{ body: FormData; answer: ReceiptReading }>()("POST", "/trips/:id/expenses/read-receipt"),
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
  travel: {
    options: endpoint<{ query: TravelOptionsQuery; answer: TravelOptionsResult }>()("GET", "/travel-options"),
    /** `codes` is up to 30 city codes with commas between them. */
    matrix: endpoint<{ query: { codes: string }; answer: TravelMatrixResult }>()("GET", "/travel-matrix"),
  },
  nearby: {
    /** `at` is the local date and time there, "2027-04-06T12:30". */
    find: endpoint<{ query: { lat: number; lon: number; at?: string }; answer: NearbyResponse }>()("GET", "/trips/:id/nearby"),
  },
  reminders: {
    get: endpoint<{ answer: RemindersView }>()("GET", "/trips/:id/reminders"),
    save: endpoint<{ body: ReminderSettingsBody; answer: RemindersView }>()("PUT", "/trips/:id/reminders"),
  },
  camera: {
    read: endpoint<{ body: FormData; answer: CameraResult }>()("POST", "/camera"),
  },
  votes: {
    votes: endpoint<{ answer: VotesView }>()("GET", "/trips/:id/votes"),
    setDone: endpoint<{ body: VoteDoneBody; answer: VotesView }>()("PUT", "/trips/:id/votes/done"),
    startRound: endpoint<{ body: VoteRoundBody; answer: VotesView }>()("POST", "/trips/:id/votes/round"),
    stopRound: endpoint<{ answer: VotesView }>()("DELETE", "/trips/:id/votes/round"),
    remind: endpoint<{ body: VoteRemindBody; answer: { sent: number; already: number; unreachable: number } }>()("POST", "/trips/:id/votes/remind"),
    polls: endpoint<{ answer: PollsView }>()("GET", "/trips/:id/polls"),
    addOption: endpoint<{ body: PollOptionBody; answer: PollsView }>()("POST", "/trips/:id/polls"),
    answerOption: endpoint<{ body: PollAnswerBody; answer: PollsView }>()("PUT", "/poll-options/:id/answer"),
    removeOption: endpoint<{ answer: PollsView }>()("DELETE", "/poll-options/:id"),
    chooseOption: endpoint<{ answer: { tripId: string; routeId: string | null } }>()("POST", "/poll-options/:id/choose"),
    budgetLimit: endpoint<{ answer: BudgetLimitView }>()("GET", "/trips/:id/budget-limit"),
    setBudgetLimit: endpoint<{ body: BudgetLimitBody; answer: BudgetLimitView }>()("PUT", "/trips/:id/budget-limit"),
    draft: endpoint<{ query: DayDraftQuery; answer: DayDraftView }>()("GET", "/routes/:id/day-draft"),
    applyDraft: endpoint<{ body: DayDraftBody; answer: DayDraftResult }>()("PUT", "/routes/:id/day-draft"),
    clearDraft: endpoint<{ answer: RouteView }>()("DELETE", "/routes/:id/day-draft"),
    rainSwaps: endpoint<{ answer: RainSwapView[] }>()("GET", "/routes/:id/rain-swaps"),
  },
  packing: {
    list: endpoint<{ answer: PackingView }>()("GET", "/trips/:id/packing"),
    add: endpoint<{ body: PackingItemBody; answer: PackingItemView }>()("POST", "/trips/:id/packing"),
    update: endpoint<{ body: PackingItemPatch; answer: PackingItemView }>()("PATCH", "/packing/:id"),
    check: endpoint<{ body: PackingCheckBody; answer: PackingItemView }>()("POST", "/packing/:id/check"),
    remove: endpoint<{ answer: void }>()("DELETE", "/packing/:id"),
  },
  documents: {
    list: endpoint<{ answer: DocumentsView }>()("GET", "/trips/:id/documents"),
    add: endpoint<{ body: FormData; answer: DocumentView }>()("POST", "/trips/:id/documents"),
    update: endpoint<{ body: DocumentPatch; answer: DocumentView }>()("PATCH", "/documents/:id"),
    remove: endpoint<{ answer: void }>()("DELETE", "/documents/:id"),
  },
  handy: {
    list: endpoint<{ answer: HandyView }>()("GET", "/trips/:id/handy"),
    add: endpoint<{ body: HandyBody; answer: HandyView }>()("POST", "/trips/:id/handy"),
    update: endpoint<{ body: HandyBody; answer: HandyView }>()("PUT", "/handy/:id"),
    remove: endpoint<{ answer: void }>()("DELETE", "/handy/:id"),
  },
  goodToKnow: {
    forRoute: endpoint<{ answer: GoodToKnowView }>()("GET", "/routes/:id/good-to-know"),
  },
  funnel: {
    view: endpoint<{ query: { days: number }; answer: FunnelView }>()("GET", "/admin/funnel"),
  },
  files: {
    /** A short-lived address to show the file from. */
    get: endpoint<{ answer: FileUrl }>()("GET", "/files/:id"),
  },
  mcp: {
    /** The token is shown this once. */
    addApp: endpoint<{ body: { app?: string }; answer: { token: string; url: string; expiresAt: string } }>()("POST", "/me/ai-apps"),
    removeApps: endpoint<{ answer: void }>()("DELETE", "/me/ai-apps"),
  },
  climate: {
    /** `cities` is the city codes with commas between them. */
    get: endpoint<{ query: { cities: string }; answer: ClimateResponse }>()("GET", "/climate"),
  },
  meta: {
    cities: endpoint<{ query: { q: string; limit: number }; answer: City[] }>()("GET", "/cities"),
    towns: endpoint<{ query: { q: string }; answer: TownResult[] }>()("GET", "/cities/towns"),
    addTown: endpoint<{ body: CreateTownBody; answer: City }>()("POST", "/cities"),
    path: endpoint<{ query: { from: string; to: string; by: string; railOnly: boolean }; answer: PathResult }>()("GET", "/paths"),
  },
} as const;

/** Every endpoint in the table, for a test that checks them all. */
export const allEndpoints = (): Endpoint[] => Object.values<Record<string, Endpoint>>(endpoints).flatMap((area) => Object.values(area));
