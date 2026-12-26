import { randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import Fastify, { type FastifyBaseLogger, type FastifyInstance, type FastifyRequest, type InjectOptions } from "fastify";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { checkAccess, checkDeclared, type Access, type Granted, type RouteEntry } from "./access";
import { createAuth, type Auth, type AuthUser } from "./auth";
import type { Config } from "./config";
import type { GraphClient } from "./db/graph";
import { AppError, badRequest, forbidden, unauthorized } from "./errors";
import { createRedisBus, LiveHub, type LiveChange } from "./live";
import { createModules, type AppBase, type ModuleOptions } from "./modules";
import { publicRules, RateLimiter } from "./services/rate-limit";
import { createRepositories, type Repositories } from "./repositories";
import { preloadQueries } from "./repositories/queries";
import type { Model } from "./ai";
import { activityRoutes } from "./routes/activities";
import { assistantRoutes } from "./routes/assistant";
import { mcpRoutes } from "./routes/mcp";
import { authRoutes } from "./routes/auth";
import { bookingCheckoutRoutes } from "./routes/booking-checkout";
import { bookingsRoutes } from "./routes/bookings";
import { calendarRoutes } from "./routes/calendar";
import { cameraRoutes } from "./routes/camera";
import { changeSetRoutes } from "./routes/changesets";
import { chatRoutes } from "./routes/chat";
import { climateRoutes } from "./routes/climate";
import { dataRoutes } from "./routes/data";
import { documentRoutes } from "./routes/documents";
import { expenseReadingRoutes } from "./routes/expense-reading";
import { expenseRoutes } from "./routes/expenses";
import { explorerRoutes } from "./routes/explorer";
import { fileRoutes } from "./routes/files";
import { flightRoutes } from "./routes/flights";
import { funnelRoutes } from "./routes/funnel";
import { goRoutes } from "./routes/go";
import { goodToKnowRoutes } from "./routes/good-to-know";
import { guideRoutes } from "./routes/guides";
import { handyRoutes } from "./routes/handy";
import { inboxRoutes } from "./routes/inbox";
import { instagramRoutes } from "./routes/instagram";
import { liveRoutes } from "./routes/live";
import { mapRoutes } from "./routes/map";
import { mediaRoutes } from "./routes/media";
import { metaRoutes } from "./routes/meta";
import { nearbyRoutes } from "./routes/nearby";
import { notifyRoutes } from "./routes/notify";
import { packingRoutes } from "./routes/packing";
import { profileRoutes } from "./routes/profile";
import { recommendRoutes } from "./routes/recommend";
import { reminderRoutes } from "./routes/reminders";
import { routeRoutes } from "./routes/routes";
import { searchRoutes } from "./routes/search";
import { seedRoutes } from "./routes/seed";
import { shareRoutes } from "./routes/shares";
import { stayRoutes } from "./routes/stay";
import { tasteRoutes } from "./routes/taste";
import { telegramRoutes } from "./routes/telegram";
import { todoRoutes } from "./routes/todos";
import { travelRoutes } from "./routes/travel";
import { tripRoutes } from "./routes/trips";
import { voteRoutes } from "./routes/votes";
import { watchRoutes } from "./routes/watches";
import { cloudSeverity } from "./log-severity";
import { withRedactedRequests } from "./log-redact";
import { AiLimitError, openAiBudget, type AiBudget } from "./services/ai-budget";
import type { CameraModel } from "./services/camera/model";
import type { Chat } from "./services/chat/service";
import { groupTasteSection } from "./services/taste/prompt";
import type { GuideOrderer } from "./services/guides/write-up";
import { signUpNeeded } from "./services/guests/access";
import { notifierFromConfig, type Notifier } from "./services/notify/service";
import type { NativePushSender } from "./services/notify/native";
import type { PushSender } from "./services/notify/push";
import type { Mailer } from "./services/reminders/mailer";
import type { SeedReader } from "./services/seed/reader";
import type { TasteService } from "./services/taste/service";
import { createTelegramApi } from "./services/telegram/api";
import { openFileStore, type FileStore } from "./services/uploads";
import type { Assistant } from "./services/assistant/service";
import type { Climate } from "./services/climate/service";
import type { CountryData } from "./services/entry-rules";
import type { ExpenseReader } from "./services/expense-reader";
import { countStep } from "./services/funnel";
import type { Ratings } from "./services/ratings";
import type { FlightPrices } from "./services/flights/service";
import type { Fx } from "./services/fx/service";
import { createGuards, type Guards } from "./services/guards";
import type { Ideas } from "./services/ideas/service";
import type { InboxReader } from "./services/inbox/reader";
import type { PersonalInbox } from "./services/inbox/personal";
import type { Inbox } from "./services/inbox/service";
import type { Media } from "./services/media/service";
import type { MemberActions } from "./services/members";
import type { Places } from "./services/places/service";
import type { Recommend } from "./services/recommend/service";
import type { Releases } from "./services/releases/service";
import type { RouteEdits } from "./services/route-edits";
import type { Search } from "./services/search/service";
import type { TripSetup } from "./services/setup/service";
import type { TelegramBot } from "./services/telegram/bot";
import type { InstagramBot } from "./services/instagram/bot";
import { traceRequests } from "./telemetry/http";
import { parseWebOrigins } from "./origins";

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser;
    /** What the route's declared guard found. Read it with `ctx.granted(req)`. */
    granted?: Granted;
  }
  interface FastifyInstance {
    /** Every route the app has and the access it declares, one entry for each method. HEAD and OPTIONS are left out. */
    routeTable: RouteEntry[];
  }
  interface FastifyContextConfig {
    /** What the read-only demo account sees when it calls this (non-GET) route. */
    demoMessage?: string;
    /** A guest can't call this route (any method): it answers `sign_up_needed`, and the web opens the sign-up sheet. */
    needsAccount?: boolean;
    /** Who may call this route (access.ts). The app checks it before the handler, and won't register a route without it. */
    access?: Access;
  }
}

export interface AppContext {
  config: Config;
  db: GraphClient;
  repos: Repositories;
  auth: Auth;
  guards: Guards;
  /** Flight price history and booking signal; off unless FLIGHT_PRICES_ENABLED and a provider is configured. */
  flights: FlightPrices;
  /** Exchange rates for expenses (Bank of Canada, else the built-in table). */
  fx: Fx;
  /** What the publishers behind the catalogue have now, for the Data page. */
  releases: Releases;
  /** Photos and clips for swipe cards (Wikimedia Commons, and clips the group shared). */
  media: Media;
  /** What each month is usually like in a city (Open-Meteo's weather archive, looked up once per city). */
  climate: Climate;
  /** Entry rules for the viewer's own passport, and "Good to know" facts by country (seed/). */
  countries: CountryData;
  /** Google's rating of a place, looked up when it is opened and never kept; off without GOOGLE_PLACES_API_KEY. */
  ratings: Ratings;
  /** Reads a bank screenshot or a receipt into rows to check; null without a Model. */
  expenseReader: ExpenseReader | null;
  /** Ideas looked up on Wikidata for cities the catalogue doesn't cover. */
  ideas: Ideas;
  /** Trip setup: plans a new trip from its quiz answers (Gemini on Vertex AI, or rules). */
  setup: TripSetup;
  /** The AI budget: per-person daily allowances, Gadaboo's daily spend, and a log line per Gemini call. */
  ai: AiBudget;
  /** Each person's taste quiz (spec feature 6): their answers, persona line, and what the recommender reads. */
  taste: TasteService;
  /** Files kept for trips (the uploads bucket, or a local folder outside production); null when there's nowhere. */
  files: FileStore | null;
  live: LiveHub;
  /** Tell everyone viewing the trip that `by` just changed something. */
  notify(tripId: string, change: LiveChange, by: string): void;
  /** Send one member a notice by web push, Telegram or email, as their notification settings say (services/notify). */
  notices: Notifier;
  /** Reads inbox messages (Gemini when configured, otherwise links only). */
  inboxReader: InboxReader;
  inbox: Inbox;
  /** Reads a link, text or file a new trip starts from (feature 5): the Model when there is one, otherwise cities named in text. */
  seedReader: SeedReader;
  /** Trip chat (feature 7); its routes answer 404 unless CHAT=on. */
  chat: Chat;
  /** The camera's model (feature 8); null turns the camera off. */
  cameraModel: CameraModel | null;
  /** Orders "Write it up" drafts (feature 10); null lists them as planned. */
  guideOrderer: GuideOrderer | null;
  /** Each person's own address (username@INBOX_USER_DOMAIN): matches their mail to a trip, or holds it for them to pick. */
  personalInbox: PersonalInbox;
  /** The Model the link lookup asks (Gemini with Search and Maps grounding); null when INBOX_LOOKUP is off or there is no Model. */
  lookupModel: Model | null;
  /** Finds and sets activity pins. */
  places: Places;
  /** Checks and makes every Route write, and builds the Route view a Member sees. */
  routeEdits: RouteEdits;
  /** Member actions: changes made as a Member, under that Member's own rules (the inbox and the assistant use it). */
  members: MemberActions;
  /** Semantic search over a trip's activities. */
  search: Search;
  /** "Suggested for this stop". */
  recommend: Recommend;
  /** The trip assistant; off without a Model. */
  assistant: Assistant;
  /** The Telegram bot; null unless TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET are set. */
  telegram: TelegramBot | null;
  /** The Instagram bot; null unless INSTAGRAM_ACCESS_TOKEN, INSTAGRAM_APP_SECRET and INSTAGRAM_VERIFY_TOKEN are set. */
  instagram: InstagramBot | null;
  log: FastifyBaseLogger;
  /** Logs and reports an unexpected error met outside a request, as the error handler does for one inside. */
  reportError(error: unknown, context: { method: string; route: string }): void;
  /** Calls this API in-process (for member actions). In-process calls don't count against any rate limit. */
  inject(opts: InjectOptions): Promise<{ statusCode: number; json(): unknown; body: string }>;
  /** The signed-in caller; throws 401 when there is none. */
  user(req: FastifyRequest): AuthUser;
  /** What the route's declared guard found: the Trip and the caller's role. Throws when the route declares no guard. */
  granted(req: FastifyRequest): Granted;
  parse<S extends ZodTypeAny>(schema: S, data: unknown): z.output<S>;
}

export interface BuildOptions extends ModuleOptions {
  config: Config;
  db: GraphClient;
  logger?: boolean | object;
  /** Overrides how web push messages are sent (tests); push is on only when VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set. */
  pushSender?: PushSender;
  /** Overrides how notices are emailed (tests); otherwise Postmark when POSTMARK_SERVER_TOKEN and REMINDERS_FROM_EMAIL are set. */
  mailer?: Mailer | null;
  /** Overrides how notices reach the native app (tests); otherwise the no-op sender until FCM sending is wired. */
  nativePushSender?: NativePushSender;
  /** A fake fetch for the "Near you now" rain forecast; used only with NEARBY_WEATHER=on. */
  weatherFetch?: typeof fetch;
  /** Overrides how Turnstile tokens are checked with Cloudflare (tests); checked only when TURNSTILE_SECRET is set. */
  turnstileFetch?: typeof fetch;
  /** Receives unexpected (500) errors, e.g. to report them to Sentry. */
  onError?: (error: unknown, context: { method: string; route: string }) => void;
  /** Hands the built context to tests, which call modules (member actions, the live hub) directly. */
  expose?: (ctx: AppContext) => void;
  /** For tests only: adds routes once the app has its own. They declare their access like any other. */
  extraRoutes?: (app: FastifyInstance) => void;
}

/** The header that marks a request this process made to itself (ctx.inject). */
const IN_PROCESS_HEADER = "x-gadaboo-in-process";

export async function buildApp({
  config,
  db,
  logger = true,
  onError,
  expose,
  extraRoutes,
  pushSender,
  mailer,
  nativePushSender,
  weatherFetch,
  turnstileFetch,
  ...moduleOptions
}: BuildOptions): Promise<FastifyInstance> {
  preloadQueries(db.dialect);
  const app = Fastify({
    // Request logs never carry a location: the nearby route's query string is dropped (log-redact.ts).
    logger:
      logger === true
        ? withRedactedRequests({ level: config.LOG_LEVEL, formatters: { level: cloudSeverity } })
        : typeof logger === "object"
          ? withRedactedRequests(logger)
          : logger,
    // Only the proxies we know about: with `true`, the left-most X-Forwarded-For entry (which the client writes) would
    // become req.ip, and per-address rate limits could be dodged with a made-up header.
    trustProxy: config.TRUST_PROXY_HOPS > 0 ? (_address: string, hop: number) => hop < config.TRUST_PROXY_HOPS : false,
    bodyLimit: 64 * 1024,
    // Booking link ids (GET /go/:linkId) carry the whole search link, longer than the default 100.
    routerOptions: { maxParamLength: 4096 },
  });
  // First, so a request's span wraps every other hook, the handler, the database and the AI (off without a tracer).
  traceRequests(app);

  // Before any route, so the table has them all. A route with no declaration, or a malformed one, fails here, before the
  // app can start.
  const routeTable: RouteEntry[] = [];
  app.decorate("routeTable", routeTable);
  app.addHook("onRoute", ({ method, url, config: declared }) => {
    const methods = [method].flat();
    const route = `${methods.join(",")} ${url}`;
    // The one route let through is the catch-all @fastify/cors adds for preflights. The plugin answers those in its own
    // hook, and the route's handler gives nothing away.
    if (declared?.access !== undefined) checkDeclared(declared.access, route);
    else if (route !== "OPTIONS *") throw new Error(`${route} declares no access`);
    for (const m of methods) {
      if (m !== "HEAD" && m !== "OPTIONS") routeTable.push({ method: m, url, access: declared?.access });
    }
  });

  await app.register(cors, {
    origin: parseWebOrigins(config.WEB_ORIGIN).cors,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    // Browsers keep a preflight's answer this long (seconds; Chrome stops at two hours), so most requests from the
    // web app go out without one first.
    maxAge: 86_400,
  });

  // Basic hardening headers on every API answer (the API serves JSON and calendar files, never pages).
  app.addHook("onSend", async (_req, reply) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("x-frame-options", "DENY");
    reply.header("cross-origin-resource-policy", "cross-origin");
    if (config.NODE_ENV === "production") reply.header("strict-transport-security", "max-age=31536000; includeSubDomains");
  });

  // In-process calls carry this key, made fresh for each process and never configured, so no outside request can
  // know it. The rate limits trust it: every in-process call arrives from 127.0.0.1 and would otherwise share one bucket.
  const inProcessKey = Buffer.from(randomBytes(32).toString("base64url"));
  const fromThisProcess = (req: FastifyRequest) => {
    const given = req.headers[IN_PROCESS_HEADER];
    if (typeof given !== "string") return false;
    const bytes = Buffer.from(given);
    return bytes.length === inProcessKey.length && timingSafeEqual(bytes, inProcessKey);
  };

  // Rate limits per address: a general one for everything, and stricter ones for what anyone can call unsigned.
  const perMinute = config.RATE_LIMIT_PER_MINUTE ?? (config.NODE_ENV === "test" ? 0 : 600);
  if (perMinute > 0) {
    const limiter = new RateLimiter();
    const rules = publicRules(config.RATE_LIMIT_PUBLIC_PER_MINUTE);
    app.addHook("onRequest", async (req, reply) => {
      const route = req.routeOptions.url ?? "";
      if (route === "/health" || req.method === "OPTIONS" || fromThisProcess(req)) return;
      const rule = rules.find((r) => r.matches(req.method, route));
      // Calendar feeds are fetched by calendar services from a few shared addresses for all their users, so they
      // are limited per feed (its token) rather than per address, and don't count against the address.
      const key = rule?.keyBy === "path" ? `${rule.name}:${req.url.split("?")[0]}` : `${rule?.name}:${req.ip}`;
      const wait = (rule?.keyBy === "path" ? null : limiter.take(`all:${req.ip}`, perMinute)) ?? (rule ? limiter.take(key, rule.perMinute) : null);
      if (wait !== null) {
        reply.header("retry-after", String(wait));
        throw new AppError(429, "rate_limited", `Too many requests. Try again in ${wait} second${wait === 1 ? "" : "s"}.`);
      }
    });
  }

  const repos = createRepositories(db);
  const auth = createAuth(config);
  const knownUsers = new Map<string, number>();
  const bus = config.LIVE_BUS === "redis" ? await createRedisBus(config.LIVE_REDIS_URL ?? config.FALKORDB_URL, app.log) : null;
  const live = new LiveHub({ bus });
  app.addHook("onClose", async () => {
    live.closeAll();
    await bus?.close();
  });

  // Verify the bearer token (if any) and map it to a User node.
  app.addHook("preHandler", async (req) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return;
    const user = await auth.verify(header.slice(7));
    // An AI app's token opens /mcp and nothing else (the MCP route checks it hasn't been revoked).
    if (user.mcp && req.routeOptions.url !== "/mcp") throw unauthorized("This token is for AI apps and only works on /mcp.");
    const seen = user.mcp ? undefined : knownUsers.get(user.id);
    // A token from before its account was deleted would otherwise bring the account back.
    if ((!seen || Date.now() - seen > 10 * 60_000) && (user.issuedAt ?? 0) <= (await repos.users.deletedAt(user.id))) throw unauthorized("This account was deleted. Sign in again to start a new one.");
    // An AI app acts for an account that exists; only signing in makes one.
    if (!user.mcp && (!seen || Date.now() - seen > 10 * 60_000)) {
      // The first time a real account is seen is the one time it counts as created.
      const joined = !user.guest && !user.isDemo ? () => void countStep(repos, req, "account_created") : undefined;
      await repos.users.upsert(user, joined);
      if (knownUsers.size > 10_000) knownUsers.clear();
      knownUsers.set(user.id, Date.now());
    }
    req.authUser = fromThisProcess(req) ? { ...user, inProcess: true } : user;
    // The demo account can look at everything it is invited to and change nothing.
    if (user.isDemo && req.method !== "GET" && req.method !== "HEAD") {
      throw forbidden(req.routeOptions.config.demoMessage ?? "The demo account is read-only");
    }
    // Guests (spec feature 2) can plan their own trips; inviting, sharing and linking other apps need an account.
    if (user.guest && req.routeOptions.config.needsAccount) throw signUpNeeded();
  });

  const ai = await openAiBudget(config, db, app.log);
  app.addHook("onClose", () => ai.close());
  const telegramApi = config.TELEGRAM_BOT_TOKEN ? (moduleOptions.telegramApi ?? createTelegramApi(config.TELEGRAM_BOT_TOKEN, config.TELEGRAM_API_BASE)) : null;

  const base: AppBase = {
    config,
    db,
    repos,
    auth,
    guards: createGuards(repos),
    live,
    ai,
    files: await openFileStore(config, db),
    notices: notifierFromConfig(config, repos.notify, {
      ...(pushSender ? { pushSender } : {}),
      ...(nativePushSender ? { nativeSender: nativePushSender } : {}),
      ...(mailer !== undefined ? { mailer } : {}),
      telegram: telegramApi,
      log: app.log,
    }),
    notify(tripId, change, by) {
      live.publish(tripId, change, by);
      // The agent's changes also show in trip chat as a small line.
      if (change.kind === "changeset") void ctx.chat.changeLine(tripId, change, by);
    },
    log: app.log,
    reportError(error, context) {
      app.log.error({ err: error, ...context }, "unhandled error");
      onError?.(error, context);
    },
    inject: (opts) => app.inject({ ...opts, headers: { ...opts.headers, [IN_PROCESS_HEADER]: inProcessKey.toString() } }),
    user(req) {
      if (!req.authUser) throw unauthorized();
      return req.authUser;
    },
    granted(req) {
      if (!req.granted) throw new Error("This route declares no guarded access");
      return req.granted;
    },
    parse(schema, data) {
      const result = schema.safeParse(data ?? {});
      if (!result.success) throw badRequest("Invalid request", result.error.flatten());
      return result.data;
    },
  };
  const ctx: AppContext = { ...base, ...createModules(base, moduleOptions) };
  expose?.(ctx);

  // Check the access the route declares. A hook of its own, after the one that reads the token and applies the demo and
  // guest blocks, because that one stops early when there is no token.
  app.addHook("preHandler", async (req) => {
    const { access } = req.routeOptions.config;
    if (!access) return; // A path with no route, or the CORS catch-all.
    const granted = await checkAccess(access, req, ctx.guards, ctx.user);
    if (granted) req.granted = granted;
  });

  app.setErrorHandler((error, req, reply) => {
    if (error instanceof AppError) {
      if (error instanceof AiLimitError) reply.header("retry-after", String(error.retryAfter));
      return reply.status(error.status).send({
        error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) },
      });
    }
    if (error instanceof ZodError) {
      return reply.status(400).send({ error: { code: "bad_request", message: "Invalid request", details: error.flatten() } });
    }
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.status(status).send({ error: { code: "bad_request", message: error instanceof Error ? error.message : "Bad request" } });
    }
    req.log.error({ err: error }, "unhandled error");
    onError?.(error, { method: req.method, route: req.routeOptions.url ?? "unknown" });
    return reply.status(500).send({ error: { code: "internal", message: "Something went wrong" } });
  });

  app.setNotFoundHandler((req, reply) =>
    reply.status(404).send({ error: { code: "not_found", message: `No route for ${req.method} ${req.url}` } }),
  );

  // Waits for @gadaboo in trip chat to finish writing, and for chat's notices and mirrored lines (tests); the chat
  // routes, in the scope below, supply it.
  let chatIdle: () => Promise<void> = async () => undefined;
  app.decorate("chatAgentIdle", () => chatIdle());
  await app.register(async (scope) => {
    metaRoutes(scope, ctx);
    dataRoutes(scope, ctx);
    authRoutes(scope, ctx, { turnstileFetch });
    tasteRoutes(scope, ctx);
    tripRoutes(scope, ctx);
    routeRoutes(scope, ctx);
    activityRoutes(scope, ctx);
    liveRoutes(scope, ctx);
    travelRoutes(scope, ctx);
    bookingsRoutes(scope, ctx);
    expenseRoutes(scope, ctx);
    reminderRoutes(scope, ctx);
    notifyRoutes(scope, ctx);
    todoRoutes(scope, ctx);
    voteRoutes(scope, ctx);
    packingRoutes(scope, ctx);
    documentRoutes(scope, ctx);
    handyRoutes(scope, ctx);
    goodToKnowRoutes(scope, ctx);
    expenseReadingRoutes(scope, ctx);
    profileRoutes(scope, ctx, { forgetUser: (id) => void knownUsers.delete(id) });
    funnelRoutes(scope, ctx);
    mediaRoutes(scope, ctx);
    climateRoutes(scope, ctx);
    inboxRoutes(scope, ctx);
    seedRoutes(scope, ctx);
    fileRoutes(scope, ctx);
    shareRoutes(scope, ctx);
    telegramRoutes(scope, ctx);
    instagramRoutes(scope, ctx);
    explorerRoutes(scope, ctx);
    stayRoutes(scope, ctx);
    mapRoutes(scope, ctx);
    calendarRoutes(scope, ctx);
    flightRoutes(scope, ctx);
    watchRoutes(scope, ctx);
    goRoutes(scope, ctx);
    bookingCheckoutRoutes(scope, ctx);
    assistantRoutes(scope, ctx);
    mcpRoutes(scope, ctx);
    chatIdle = chatRoutes(scope, ctx, { chat: ctx.chat, groupTaste: (tripId) => groupTasteSection(repos, tripId) }).idle;
    changeSetRoutes(scope, ctx);
    searchRoutes(scope, ctx);
    recommendRoutes(scope, ctx);
    cameraRoutes(scope, ctx, { model: ctx.cameraModel });
    guideRoutes(scope, ctx, {
      orderer: ctx.guideOrderer,
      sectionsFile:
        config.WIKIVOYAGE_SECTIONS_FILE ?? join(config.SEED_DIR ?? fileURLToPath(new URL("../../../seed", import.meta.url)), "wikivoyage-sections.json"),
    });
    nearbyRoutes(scope, ctx, { weatherFetch });
  });
  extraRoutes?.(app);

  return app;
}
