// Places more than one trip holds, one row for each of the trips. Copies of a shared route used to link the catalogue
// places they planned; nothing makes one now, and services/shares/split.ts gives each trip its own.
MATCH (a:Activity)-[:FOR]->(t:Trip)
WITH a, count(DISTINCT t) AS trips
WHERE trips > 1
MATCH (a)-[:FOR]->(t:Trip)
RETURN DISTINCT a.id AS id, a.when AS when, coalesce(a.hidden, false) AS hidden, t.id AS tripId, t.createdAt AS createdAt
