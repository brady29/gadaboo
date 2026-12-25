# Data page: how current the sources are

Approved 24 December 2026.

## Why

`/data` is public and reads the graph, but it can't say whether its data is behind. On 24 December it showed the Overture release of 18 November while Overture had published one on 16 December. It is also long (about 12 phone screens), and pipeline steps come before the sources.

## Goal

Someone opening the page sees at once how many places there are, how old the data is, and whether a source has something newer.

Not goals: loading new places, running the pipeline, or changing the menu. Failure would be losing an attribution or licence the sources require, or saying a source is up to date when nobody checked.

## Design

- **Top:** places and cities, the data's date, and one plain line on the sources, such as "Overture Maps Places has a newer release: Dec 16, 2026". A failed quality check shows here too.
- **Sources:** one compact row each: what it gives, how many places use it, our version, the newest version. Attribution and licence stay visible; licence detail and allowed uses open on a tap.
- **Live checks:** the API asks Overture (its public release list) at most once a day and keeps the answer in the graph. The Bank of Canada row shows the day of the rates the app already fetches daily for expenses. Every other source shows when we last fetched it. A failed check says so.
- **Numbers from the graph:** places by city, places by kind, and how many places more than one source lists.
- **Behind the scenes:** pipeline and latest load, quality checks, AI summaries, stay prices, photos, recommendations and AI in use, each folded with a one-line summary. A failed check opens its fold.

## Approaches

1. **A separate `GET /data/releases`, streamed into the page (picked).** A slow or failing publisher never holds up the page.
2. Add it to `GET /data/sources`. One read, but a slow publisher delays everything.
3. A scheduled job writes the newest versions. No visitor ever waits, but it is one more job to run and watch.

## Left to the builder

Spacing and copy within `GLOSSARY.md`. `DATA_RELEASES=off` turns the Overture check off; it is off in tests.
