// Every data source behind the catalogue, with how many listed catalogue places cite it. A trip's own looked-up ideas
// don't count (see by-city.cypher). Picks are only ever a trip's own ideas, so theirs counts each pick once, however
// many trips have it.
MATCH (d:DataSource)
OPTIONAL MATCH (a:Activity)-[r:FROM_SOURCE]->(d)
WHERE coalesce(a.listed, true) = true AND coalesce(a.hidden, false) = false
  AND (d.id = 'picks' OR NOT substring(coalesce(a.catalogueId, a.id), 4) CONTAINS '-')
WITH d, count(DISTINCT CASE WHEN d.id = 'picks' THEN r.sourceId ELSE a.id END) AS activities
RETURN d {.id, .name, .url, .licence, .licenceDetail, .licenceUrls, .attribution, .termsCheckedOn, .allowedUses, .enabled,
          .version, .fetchedAt, .stagedRows} AS source,
       activities
ORDER BY d.name
