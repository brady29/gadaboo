/**
 * The settings in config.ts, the names in .env.example and what deploy.yml passes the API, compared, so a new
 * setting gets documented and someone decides how production gets it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, SETTING_NAMES, type Config } from "../src/config";

/** Setting → why deploy needn't pass it. */
const DEFAULT_IN_PRODUCTION: Record<string, string> = {
  PORT: "Cloud Run sets it",
  HOST: "every interface, which Cloud Run needs to reach the API",
  LOG_LEVEL: "info keeps the request and \"ai call\" lines docs/operations.md charts",
  NEO4J_URI: "read only with DB_DIALECT=neo4j, and production runs FalkorDB",
  NEO4J_USER: "read only with DB_DIALECT=neo4j, and production runs FalkorDB",
  NEO4J_PASSWORD: "read only with DB_DIALECT=neo4j, and production runs FalkorDB",
  NEO4J_DATABASE: "read only with DB_DIALECT=neo4j, and production runs FalkorDB",
  DB_QUERY_TIMEOUT_MS: "tuning: 5 seconds is the production limit",
  AUTH_DEV_LOGIN: "refused in production",
  AUTH_AUDIENCE: "unset, the API checks a Clerk token's signature and issuer but not its audience",
  SCHEMA_DIR: "the API's Dockerfile sets it",
  SEED_DIR: "the API's Dockerfile sets it",
  SEED_OWNER_INVITE: "a fixed invite token is for local runs, and production makes a random one",
  INBOX_UNVERIFIED_DAILY_LIMIT: "tuning: 20 a day is the production limit",
  INBOX_TRIP_UNVERIFIED_DAILY_LIMIT: "tuning: 100 a day is the production limit",
  TELEGRAM_API_BASE: "tests only",
  INSTAGRAM_WEBHOOK_WAIT_MS: "tuning: 10 seconds, then the API answers Meta and finishes the rest after",
  INSTAGRAM_API_BASE: "tests only",
  SEED_MODEL: "follows INBOX_MODEL, which deploy passes",
  GOOGLE_CLOUD_PROJECT: "deploy passes VERTEX_PROJECT_ID, which is read first",
  GEMINI_API_KEY: "local development only: production calls Vertex AI as its service account",
  FLIGHT_SEARCH_BROWSER: "the API's Dockerfile installs Chromium and sets it",
  FLIGHT_SEARCH_TIMEOUT_MS: "tuning: 30 seconds is the production limit",
  PLANNER_TIMEOUT_MS: "tuning: 90 seconds, after which the rules' draft stands",
  PLANNER_MAX_ROUNDS: "tuning: 6 model requests a plan is the production limit",
  AI_MEMBER_AGENT_TURNS: "deploy passes ASSISTANT_DAILY_LIMIT, which sets the same allowance",
  AI_MEMBER_SETUPS: "tuning: 6 a day is the production limit (AI_DAILY_BUDGET_USD doesn't stop members)",
  AI_MEMBER_READS: "tuning: 40 a day is the production limit (AI_DAILY_BUDGET_USD doesn't stop members)",
  AI_MEMBER_CAMERA: "tuning: 40 a day is the production limit (AI_DAILY_BUDGET_USD doesn't stop members)",
  AI_GUEST_AGENT_TURNS: "tuning: 15 a day, and guests are paused past 80% of AI_DAILY_BUDGET_USD",
  AI_GUEST_SETUPS: "tuning: 2 a day, and guests are paused past 80% of AI_DAILY_BUDGET_USD",
  AI_GUEST_READS: "tuning: 5 a day, and guests are paused past 80% of AI_DAILY_BUDGET_USD",
  AI_GUEST_CAMERA: "tuning: 10 a day, and guests are paused past 80% of AI_DAILY_BUDGET_USD",
  AI_GUESTS_PER_IP: "tuning: 3 a day is the production limit",
  AI_PRICES_JSON: "default until the owner decides",
  AI_USAGE_STORE: "follows LIVE_BUS, which deploy passes",
  UPLOADS_DIR: "local development and tests: production keeps files in UPLOADS_BUCKET",
  SEARCH_EMBEDDER: "follows the Cloudflare secrets, which CLOUDFLARE_QUERY_EMBEDDING switches in deploy",
  CLOUDFLARE_EMBED_MODEL: "must be the model the pipeline embedded the places with",
  SEARCH_FAKE_DIMS: "tests only: the fake embedder is refused in production",
  SEARCH_EMBED_TIMEOUT_MS: "tuning: 2.5 seconds, then search matches words only",
  SEARCH_VECTOR_PATH: "auto uses the index, and the exact scan when a search is filtered or the index fails",
  SEARCH_STATE_TTL_MS: "tuning: a new load shows up within 10 seconds",
  SEARCH_RATE_PER_MINUTE: "tuning: 30 a minute is the production limit",
  SEARCH_DAILY_LIMIT: "tuning: 150 a day is the production limit",
  GEOCODER: "default until the owner decides",
  GEOCODER_USER_AGENT: "already names the app, as Nominatim and Wikimedia ask",
  FLIGHT_PRICES_DAILY_BUDGET: "read only by the flight snapshot job (scripts/setup-ops-jobs.sh)",
  FLIGHT_PRICES_WINDOW_DAYS: "read only by the flight snapshot job (scripts/setup-ops-jobs.sh)",
  FLIGHT_PRICES_MIN_INTERVAL_MS: "only the flight snapshot job (scripts/setup-ops-jobs.sh) asks the provider for prices",
  FLIGHT_PRICES_DROP_PCT: "read by the API and the flight snapshot job (scripts/setup-ops-jobs.sh), and both use the default",
  HOTEL_PRICES_PROVIDER: "none is the only provider there is",
  BOOKING_PROVIDER: "none is the only provider production accepts (demo is refused)",
  BOOKING_WEBHOOK_SECRET: "signs a real booking provider's webhook, and there is no provider yet",
  RATE_LIMIT_PER_MINUTE: "tuning: 600 a minute is the production limit",
  TRUST_PROXY_HOPS: "1 is Cloud Run's own proxy",
  RATE_LIMIT_PUBLIC_PER_MINUTE: "tuning: 20 a minute is the production limit",
  LIVE_REDIS_URL: "unset, the API uses FALKORDB_URL's Redis, the one production has",
  POSTMARK_API_BASE: "Postmark's own address, for the API and the reminders job",
  GUIDE_MODEL: "default until the owner decides",
  WIKIVOYAGE_SECTIONS_FILE: "the API looks in the image's seed folder, but the file isn't committed yet, so no sections show",
  TURNSTILE_VERIFY_URL: "tests only",
  TASTE_MODEL: "default until the owner decides",
  CAMERA_MODEL: "default until the owner decides",
};

/** A name in .env.example the API doesn't read → who does. */
const READ_ELSEWHERE: Record<string, string> = {
  NEXT_PUBLIC_API_URL: "the web app",
  NEXT_PUBLIC_SITE_URL: "the web app's public pages",
  NEXT_PUBLIC_SUPPORT_EMAIL: "the web app's privacy and terms pages",
  NEXT_PUBLIC_OPERATOR_NAME: "the web app's privacy and terms pages",
  NEXT_PUBLIC_MAP_STYLE: "the web app's map",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "the web app's sign-in",
  CLERK_SECRET_KEY: "the web app's Clerk middleware",
  NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED: "Clerk, in the web app",
  NEXT_PUBLIC_SENTRY_DSN: "the web app's error reporting",
  OTEL_EXPORTER_OTLP_HEADERS: "the OTLP trace exporter",
  BUNDLE_LOCATION: "the data load job",
  CATALOGUE_TRIP_ID: "the data load job",
  EMBEDDINGS_LOCATION: "the data load job",
  BACKUP_LOCATION: "the backup job",
  BACKUP_DRILL: "the backup job",
  BACKUP_KEEP_DAILY: "the backup job",
  BACKUP_KEEP_WEEKLY: "the backup job",
  BACKUP_KEEP_MONTHLY: "the backup job",
};

/**
 * Names deploy.yml gives a fixed value, a secret that always exists, or a variable production can't run without
 * (its default is a local development address, so an empty value must not turn into it).
 */
const ALWAYS_SET = [
  "NODE_ENV",
  "APP_JWT_SECRET",
  "FALKORDB_URL",
  "SENTRY_RELEASE",
  "DB_AUTO_MIGRATE",
  "DB_AUTO_SEED",
  "PUBLIC_WEB_URL",
  "WEB_ORIGIN",
];

const root = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

/**
 * The settings a piece of deploy.yml hands to Cloud Run: the entries of its --set-env-vars string, and those the job
 * adds to SECRETS for --set-secrets. YAML comments and other shell assignments don't count.
 */
function passedIn(text: string): Set<string> {
  const code = text.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
  const quoted = (pattern: RegExp) => [...code.matchAll(pattern)].map((m) => m[1]!);
  const entries = [
    ...quoted(/--set-env-vars "\^##\^([^"]*)"/g).flatMap((list) => list.split("##")),
    ...(code.includes('--set-secrets "$SECRETS"') ? quoted(/\bSECRETS="([^"]*)"/g).flatMap((list) => list.split(",")) : []),
  ];
  const names = entries.flatMap((entry) => /^([A-Z][A-Z0-9_]+)=/.exec(entry)?.[1] ?? []);
  return new Set(names.filter((n) => SETTING_NAMES.includes(n)));
}

const envNames = new Set([...read(".env.example").matchAll(/^#? ?([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]!));
const apiJob = /^ {2}api:\n[\s\S]*?(?=^ {2}web:\n)/m.exec(read(".github/workflows/deploy.yml"))![0];
const passed = passedIn(apiJob);

describe("settings", () => {
  it("documents every setting in .env.example", () => expect(SETTING_NAMES.filter((n) => !envNames.has(n))).toEqual([]));

  it(".env.example names only settings, or names something else reads", () =>
    expect([...envNames].filter((n) => !SETTING_NAMES.includes(n) && !(n in READ_ELSEWHERE))).toEqual([]));

  it("gives no other reader for a name that is a setting or gone", () =>
    expect(Object.keys(READ_ELSEWHERE).filter((n) => !envNames.has(n) || SETTING_NAMES.includes(n))).toEqual([]));

  it("passes every setting to production, or says why the default is right", () =>
    expect(SETTING_NAMES.filter((n) => !passed.has(n) && !(n in DEFAULT_IN_PRODUCTION))).toEqual([]));

  it("gives no reason for a setting that is passed or gone", () =>
    expect(Object.keys(DEFAULT_IN_PRODUCTION).filter((n) => passed.has(n) || !SETTING_NAMES.includes(n))).toEqual([]));

  const base = { APP_JWT_SECRET: "x".repeat(32) };
  it.each([...passed].filter((n) => !ALWAYS_SET.includes(n)))("%s passed empty loads as its default", (name) =>
    expect(loadConfig({ ...base, [name]: "" })[name as keyof Config]).toEqual(loadConfig(base)[name as keyof Config]));

  it.each(["WEB_ORIGIN", "PUBLIC_WEB_URL"] as const)("%s passed empty stays empty, not a development address", (name) =>
    expect(loadConfig({ ...base, [name]: "" })[name]).toBe(""));

  it("an entry of --set-env-vars is passed", () =>
    expect(passedIn('--set-env-vars "^##^CHAT=on##OPENVERSE_CLIENT_ID=$OPENVERSE_CLIENT_ID" \\\n')).toEqual(new Set(["CHAT", "OPENVERSE_CLIENT_ID"])));

  it("an entry of --set-secrets is passed", () => {
    const secrets = 'SECRETS="APP_JWT_SECRET=a:latest"\nif [ -n "$B" ]; then SECRETS="$SECRETS,YOUTUBE_API_KEY=$B:latest,VAPID_PUBLIC_KEY=$C:latest"; fi\n';
    expect(passedIn(`${secrets}--set-secrets "$SECRETS"\n`)).toEqual(new Set(["APP_JWT_SECRET", "YOUTUBE_API_KEY", "VAPID_PUBLIC_KEY"]));
    expect(passedIn(secrets), "the list is built but never handed over").toEqual(new Set());
  });

  it("a shell assignment of a setting's name is not passed", () =>
    expect(passedIn('if [ -n "$X" ]; then CHAT=on; else OPENVERSE_CLIENT_ID=""; fi\n--set-env-vars "^##^SHARES=on"\n')).toEqual(new Set(["SHARES"])));

  it("a name in a deploy.yml comment is not passed", () => expect(passedIn('# --set-env-vars "^##^CHAT=on"\n')).toEqual(new Set()));
});
