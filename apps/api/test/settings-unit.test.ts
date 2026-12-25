/**
 * The settings in config.ts, the names in .env.example and what deploy.yml passes the API, compared, so a new
 * setting gets documented and someone decides how production gets it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, SETTING_NAMES, type Config } from "../src/config";

/** Setting → why deploy needn't pass it. */
const DEFAULT_IN_PRODUCTION: Record<string, string> = {};

/** A name in .env.example the API doesn't read → who does. */
const READ_ELSEWHERE: Record<string, string> = {
  NEXT_PUBLIC_API_URL: "the web app",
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

/** The settings a piece of deploy.yml passes: each name followed by "=" outside a YAML comment. */
function passedIn(text: string): Set<string> {
  const code = text.split("\n").filter((line) => !/^\s*#/.test(line));
  const names = [...code.join("\n").matchAll(/\b([A-Z][A-Z0-9_]+)=/g)].map((m) => m[1]!);
  return new Set(names.filter((n) => SETTING_NAMES.includes(n)));
}

const envNames = new Set([...read(".env.example").matchAll(/^#? ?([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]!));
const apiJob = /^ {2}api:\n[\s\S]*?(?=^ {2}web:\n)/m.exec(read(".github/workflows/deploy.yml"))![0];
const passed = passedIn(apiJob);

describe("settings", () => {
  it("documents every setting in .env.example", () => expect(SETTING_NAMES.filter((n) => !envNames.has(n))).toEqual([]));

  it(".env.example names only settings, or names something else reads", () =>
    expect([...envNames].filter((n) => !SETTING_NAMES.includes(n) && !(n in READ_ELSEWHERE))).toEqual([]));

  // Fails until the settings deploy doesn't pass are sorted; remove ".fails" then.
  it.fails("passes every setting to production, or says why the default is right", () =>
    expect(SETTING_NAMES.filter((n) => !passed.has(n) && !(n in DEFAULT_IN_PRODUCTION))).toEqual([]));

  it("gives no reason for a setting that is passed or gone", () =>
    expect(Object.keys(DEFAULT_IN_PRODUCTION).filter((n) => passed.has(n) || !SETTING_NAMES.includes(n))).toEqual([]));

  const base = { APP_JWT_SECRET: "x".repeat(32) };
  it.each([...passed].filter((n) => !ALWAYS_SET.includes(n)))("%s passed empty loads as its default", (name) =>
    expect(loadConfig({ ...base, [name]: "" })[name as keyof Config]).toEqual(loadConfig(base)[name as keyof Config]));

  it("a name in a deploy.yml comment is not passed", () => expect(passedIn("# CHAT=on\n")).toEqual(new Set()));
});
