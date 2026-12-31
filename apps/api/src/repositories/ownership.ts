/**
 * What belongs to a Trip and what belongs to a person: the one place that says so.
 *
 * Two flows have to know it, and each writes it out in Cypher: deleting a Trip (cypher/trips/delete.cypher) and a guest
 * signing up (cypher/guests/, run by claimGuest in services/guests/service.ts). Nothing here runs in the app.
 * test/ownership.test.ts reads it: it makes a Trip with one of everything below, runs both flows for real, and looks
 * through the whole graph for what they missed.
 *
 * Adding a node label, a relationship, or a property that keeps someone's id? The test fails until it is listed here,
 * then until test/ownership-kit.ts makes one, then until both flows deal with it.
 */

export interface NodeOwnership {
  /** Deleted with its Trip. False: shared by every trip, a person's own, or the app's bookkeeping. */
  trip: boolean;
  /** Properties that keep the id of a person. All of them become the account's when a guest signs up. */
  person?: readonly string[];
}

const TRIP: NodeOwnership = { trip: true };
const SHARED: NodeOwnership = { trip: false };

export const NODES: Readonly<Record<string, NodeOwnership>> = {
  // The Trip, its Routes and its library. A place that another trip also holds stays for that trip.
  Trip: { trip: true, person: ["voteStartedBy"] },
  Route: TRIP,
  Stop: TRIP,
  Leg: TRIP,
  Activity: { trip: true, person: ["createdBy"] },
  Area: { trip: true, person: ["createdBy"] },
  Hotel: { trip: true, person: ["createdBy"] },
  Comment: TRIP,
  // Photos found for an idea: its id is the idea's.
  MediaCache: TRIP,

  // What the group keeps on it.
  Expense: { trip: true, person: ["createdBy", "editedBy", "paidBy", "shares", "split"] },
  Todo: { trip: true, person: ["createdBy", "assignee", "completedBy", "doneBy"] },
  // Poll options, packing lists, documents and "Keep at hand" notes.
  GroupOption: { trip: true, person: ["createdBy"] },
  PackingItem: { trip: true, person: ["createdBy", "ownerId", "bringer"] },
  TripDocument: { trip: true, person: ["createdBy"] },
  HandyNote: { trip: true, person: ["createdBy"] },
  Booking: TRIP,
  Guide: TRIP,
  GuideReport: TRIP,
  Message: { trip: true, person: ["authorId", "askedById", "mentionsJson"] },
  Upload: { trip: true, person: ["createdBy"] },
  InboxItem: TRIP,
  InboxMessage: TRIP,
  // Holds what undoes a change, which can include a booking reference.
  ChangeSet: { trip: true, person: ["actorId", "undoneBy"] },
  AssistantThread: { trip: true, person: ["id"] },

  // Ways into it from outside.
  Invite: { trip: true, person: ["createdBy"] },
  Share: { trip: true, person: ["createdBy"] },
  CalendarFeed: TRIP,
  TelegramChat: TRIP,
  InstagramUser: TRIP,

  // Records of what was sent and shown.
  ReminderSent: TRIP,
  SuggestionShown: { trip: true, person: ["id", "userId"] },

  // A person's own.
  User: { trip: false, person: ["id"] },
  PushSubscription: SHARED,
  HeldMessage: SHARED,
  NoticeSent: { trip: false, person: ["id", "userId"] },

  // Shared by every trip.
  City: { trip: false, person: ["addedBy"] },
  Country: SHARED,
  Hub: SHARED,
  Tag: SHARED,
  DataSource: SHARED,
  SourceRelease: SHARED,
  StayMarket: SHARED,
  FlightPrice: SHARED,
  FxRates: SHARED,
  ClimateCache: SHARED,
  GeocodeCache: SHARED,

  // The app's bookkeeping.
  Usage: SHARED,
  FunnelCount: SHARED,
  // A hash of the id only.
  DeletedAccount: SHARED,
  BookingClick: SHARED,
  FlightPriceRun: SHARED,
  DataLoad: SHARED,
  StayLoad: SHARED,
  EmbeddingIndex: SHARED,
  Migration: SHARED,
  TelegramBot: SHARED,
  InstagramBot: SHARED,
  InstagramMessage: SHARED,
};

/**
 * What ties a person to things. "moves": it becomes the account's when a guest signs up. "dropped": it goes with the
 * guest, on purpose.
 */
export const PERSON_LINKS: Readonly<Record<string, "moves" | "dropped">> = {
  MEMBER_OF: "moves",
  READ_UP_TO: "moves",
  VOTED: "moves",
  ANSWERED: "moves",
  CAN_SEE: "moves",
  SAVED: "moves",
  WATCHES: "moves",
  WROTE: "moves",
  ASKED: "moves",
  MADE: "moves",
  BOOKED: "moves",
  REPORTED: "moves",
  HAS_FEED: "moves",
  HOLDS: "moves",
  PUSH_TO: "moves",
  LINKED_BY: "moves",
  // Codes for linking a chat, used once. The account's page shows its own.
  TELEGRAM_CODE: "dropped",
  INSTAGRAM_CODE: "dropped",
};

/** Relationships that keep the person's id as a property too, as "TYPE.property". */
export const PERSON_LINK_IDS: readonly string[] = ["CAN_SEE.userId"];

/** Relationships between things, never to a person. They go when either end does. */
export const OTHER_LINKS: readonly string[] = [
  "ARRIVES_VIA",
  "AT",
  "COPIED_FROM",
  "DERIVED_FROM",
  "FEEDS",
  "FOR",
  "FOR_CITY",
  "FROM",
  "FROM_SOURCE",
  "HAS_INBOX_ITEM",
  "HAS_INBOX_MESSAGE",
  "HAS_ROUTE",
  "HAS_STOP",
  "IN",
  "IN_CITY",
  "LINK",
  "MENTIONS",
  "OF",
  "ON",
  "PLANS",
  "RETURNS_VIA",
  "SERVES",
  "STAYS_AT",
  "TAGGED",
  "TO",
];

/** A guest's own settings, on their User node. They go to the account wherever it has none of its own. */
export const PERSON_SETTINGS = ["username", "tasteJson", "notifyJson", "assistantAskFirst", "passportsJson", "displayCurrency", "payJson"] as const;

/** What else a User node holds, which is the account's own business and never taken from a guest. */
export const PERSON_OWN: readonly string[] = ["id", "name", "email", "guest", "createdAt", "lastSeenAt", "mcpGen", "inboundDay", "inboundCount", "agreedVersion", "agreedAt"];

/** The only nodes that may still mention a deleted Trip, or a part of it, and why. */
export const MAY_MENTION_A_DELETED_TRIP: Readonly<Record<string, string>> = {
  BookingClick: "Counts of clicks on booking links per day, site and trip. Nothing about who clicked or what the trip was.",
  Migration: "Says a seeded route was loaded once, so that one somebody deleted isn't loaded again.",
};

/** The only nodes that may still mention a guest who signed up, and why. */
export const MAY_MENTION_A_CLAIMED_GUEST: Readonly<Record<string, string>> = {
  Usage: "What the AI budget spent on them that day. It has to add up, and it is forgotten after a week.",
};
