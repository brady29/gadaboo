// Activities in the graph by origin: the group's own, catalogue places listed by the latest bundle, and those it dropped.
// A trip's own looked-up ideas are left out of the catalogue counts, as in by-city.cypher.
MATCH (a:Activity)
WHERE coalesce(a.hidden, false) = false
WITH a, a.catalogue = true AND NOT substring(coalesce(a.catalogueId, a.id), 4) CONTAINS '-' AS bundled
RETURN sum(CASE WHEN bundled THEN 1 ELSE 0 END) AS catalogue,
       sum(CASE WHEN bundled AND coalesce(a.listed, true) = true THEN 1 ELSE 0 END) AS listed,
       sum(CASE WHEN bundled AND a.listed = false THEN 1 ELSE 0 END) AS unlisted,
       sum(CASE WHEN coalesce(a.catalogue, false) = false THEN 1 ELSE 0 END) AS handWritten,
       sum(CASE WHEN bundled AND coalesce(a.listed, true) = true AND size(coalesce(a.sourceIds, [])) > 1 THEN 1 ELSE 0 END) AS confirmed,
       sum(CASE WHEN a.enrichedAt IS NOT NULL AND coalesce(a.listed, true) = true THEN 1 ELSE 0 END) AS enriched
