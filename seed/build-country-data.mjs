// Builds seed/country-facts.json ("Good to know") and seed/passports.json (entry rules for other passports) from
// published datasets. Nothing in them is typed in by hand: a fact without a source stays null and the app says
// "check locally". Download the sources first, then:
//
//   node seed/build-country-data.mjs <folder> <YYYY-MM-DD checked>
//
// with these files in <folder>:
//   countrydb_data.cpp          https://raw.githubusercontent.com/KDE/kitinerary/master/src/lib/knowledgedb/countrydb_data.cpp
//   residential-power.csv       https://raw.githubusercontent.com/CalebBell/fluids/master/fluids/data/residential%20power.csv
//   ShortNumberMetadata.xml     https://raw.githubusercontent.com/google/libphonenumber/master/resources/ShortNumberMetadata.xml
//   currencyData.json           supplemental/currencyData.json from the npm package cldr-core
//   passport-index-tidy-iso2.csv https://raw.githubusercontent.com/ilyankou/passport-index-dataset/master/passport-index-tidy-iso2.csv
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [folder, checkedOn] = process.argv.slice(2);
if (!folder || !/^\d{4}-\d{2}-\d{2}$/.test(checkedOn ?? "")) {
  console.error("Usage: node seed/build-country-data.mjs <folder with the sources> <YYYY-MM-DD checked>");
  process.exit(1);
}
const read = (name) => readFileSync(join(folder, name), "utf8");
const out = (name) => resolve(import.meta.dirname, name);
// The hand-kept countries and the world list together are every country a stop can be in.
const world = JSON.parse(readFileSync(out("world/countries.json"), "utf8")).countries;
const isos = [...new Set([...JSON.parse(readFileSync(out("countries.json"), "utf8")), ...world].map((c) => c.iso))].sort();
const worldCurrency = new Map(world.map((c) => [c.iso, c.currency]));

/** The currency in use now: legal tender that has not ended. Where there are several (Panama), the world list's own, else the oldest. */
const regions = JSON.parse(read("currencyData.json")).supplemental.currencyData.region;
function currencyOf(iso) {
  const now = (regions[iso] ?? []).flatMap((entry) => Object.entries(entry)).filter(([, v]) => !v._to && v._tender !== "false");
  if (now.some(([code]) => code === worldCurrency.get(iso))) return worldCurrency.get(iso);
  return now.sort((a, b) => String(a[1]._from).localeCompare(String(b[1]._from)))[0]?.[0] ?? null;
}

// Driving side and plugs. KItinerary still files Myanmar under its old code, BU.
const kde = new Map();
for (const m of read("countrydb_data.cpp").matchAll(/CountryId\{"([A-Z]{2})"\}, DrivingSide::(\w+), \{([^}]*)\}/g)) {
  const plugs = [...m[3].matchAll(/Type([A-N])/g)].map((p) => p[1]);
  kde.set(m[1] === "BU" ? "MM" : m[1], { drives: m[2] === "Left" ? "left" : m[2] === "Right" ? "right" : null, plugs });
}

const power = new Map();
for (const line of read("residential-power.csv").trim().split("\n").slice(1)) {
  const cells = line.split("\t").map((c) => c.trim());
  const volts = Number(cells[3]);
  const hertz = Number(cells[4]);
  if (/^[a-z]{2}$/.test(cells[1] ?? "") && volts > 0) power.set(cells[1].toUpperCase(), { volts, hertz: hertz > 0 ? hertz : null });
}

/** Every number a libphonenumber pattern matches. A loose pattern (more than MOST numbers) says too little to show. */
const MOST = 7;
function numbers(pattern) {
  const rx = new RegExp(`^(?:${pattern.replace(/\s/g, "")})$`);
  const found = [];
  for (let n = 2; n <= 6; n++)
    for (let i = 0; i < 10 ** n; i++) {
      const s = String(i).padStart(n, "0");
      if (rx.test(s)) found.push(s);
    }
  return found.length <= MOST ? found : [];
}
const emergency = new Map();
for (const m of read("ShortNumberMetadata.xml").matchAll(/<territory id="([A-Z]{2})"[^>]*>([\s\S]*?)<\/territory>/g)) {
  const block = /<emergency>([\s\S]*?)<\/emergency>/.exec(m[2])?.[1];
  const pattern = block && /<nationalNumberPattern>([\s\S]*?)<\/nationalNumberPattern>/.exec(block)?.[1];
  if (pattern) emergency.set(m[1], numbers(pattern));
}

const facts = Object.fromEntries(
  isos.map((iso) => [
    iso,
    {
      currency: currencyOf(iso),
      drives: kde.get(iso)?.drives ?? null,
      plugs: kde.get(iso)?.plugs ?? [],
      volts: power.get(iso)?.volts ?? null,
      hertz: power.get(iso)?.hertz ?? null,
      emergency: emergency.get(iso) ?? [],
    },
  ]),
);
const lines = Object.entries(facts).map(([iso, f]) => `    ${JSON.stringify(iso)}: ${JSON.stringify(f)}`);
writeFileSync(
  out("country-facts.json"),
  `{
  "checkedOn": ${JSON.stringify(checkedOn)},
  "sources": ${JSON.stringify(
    [
      { covers: "currency", name: "Unicode CLDR", licence: "Unicode License v3", url: "https://github.com/unicode-org/cldr-json" },
      { covers: "driving side and plugs", name: "KDE KItinerary, from Wikidata", licence: "CC0 1.0", url: "https://github.com/KDE/kitinerary/blob/master/src/lib/knowledgedb/countrydb_data.cpp" },
      { covers: "voltage", name: "fluids, from Wikipedia in 2017", licence: "MIT", url: "https://github.com/CalebBell/fluids/blob/master/fluids/data/residential%20power.csv" },
      { covers: "emergency numbers", name: "Google libphonenumber", licence: "Apache 2.0", url: "https://github.com/google/libphonenumber/blob/master/resources/ShortNumberMetadata.xml" },
    ],
    null,
    2,
  ).replace(/\n/g, "\n  ")},
  "countries": {
${lines.join(",\n")}
  }
}
`,
);

// Entry rules: one string per passport, a comma-separated code per destination in the order of `destinations`.
// A number is visa-free days; f visa-free (days not given), a visa on arrival, t travel authorisation, e e-visa,
// v visa required, n no admission, - the passport's own country.
const CODES = { "visa free": "f", "visa on arrival": "a", eta: "t", "e-visa": "e", "visa required": "v", "no admission": "n", "-1": "-" };
const rows = read("passport-index-tidy-iso2.csv").trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
const destinations = [...new Set(rows.map((r) => r[1]))].sort();
const passports = {};
for (const [passport, destination, requirement] of rows) {
  const code = CODES[requirement] ?? (/^\d+$/.test(requirement) ? requirement : null);
  if (!code) throw new Error(`Unknown requirement "${requirement}" (${passport} to ${destination})`);
  (passports[passport] ??= {})[destination] = code;
}
writeFileSync(
  out("passports.json"),
  `{
  "name": "Passport Index Dataset by Ilya Ilyankou",
  "licence": "MIT",
  "url": "https://github.com/ilyankou/passport-index-dataset",
  "updatedOn": "2025-01-12",
  "checkedOn": ${JSON.stringify(checkedOn)},
  "destinations": ${JSON.stringify(destinations.join(","))},
  "passports": {
${Object.keys(passports)
  .sort()
  .map((p) => `    ${JSON.stringify(p)}: ${JSON.stringify(destinations.map((d) => passports[p][d] ?? "").join(","))}`)
  .join(",\n")}
  }
}
`,
);
console.log(`${Object.keys(facts).length} countries, ${Object.values(facts).filter((f) => f.emergency.length).length} with emergency numbers; ${Object.keys(passports).length} passports, ${destinations.length} destinations`);
