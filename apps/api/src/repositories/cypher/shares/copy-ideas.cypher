// Every idea planned on the shared route, copied as the new trip's own idea: the place and when it happens (dates
// already moved), never what the group paid, who wrote it, its source link, votes or comments.
// A catalogue place is copied too, never linked: each trip has its own ideas, so what one group votes, says, edits or
// deletes never reaches another's. Its copy also brings what the catalogue says about the place (the listed price,
// category, hours, summary and sources). From then on it is the new trip's own idea, like one its group wrote, and
// no longer a catalogue place.
// The price comes along only from a place nobody edited: a member can type what the group paid over the listed price,
// and an edit is all that is remembered of that (activities/patch.cypher).
// With no $userId (a place two trips held, being split: services/shares/split.ts) the copy keeps who added the place,
// and its price whatever it is: that trip had it already.
MATCH (t:Trip {id: $tripId})
UNWIND $ideas AS i
MATCH (src:Activity {id: i.fromId})-[:IN]->(c:City)
CREATE (a:Activity {id: i.id, title: src.title, createdAt: $now})
SET a.createdBy = coalesce($userId, src.createdBy),
    a.when = i.when, a.mapsQuery = src.mapsQuery, a.website = src.website, a.ticketUrl = src.ticketUrl,
    a.reserveUrl = src.reserveUrl, a.mapsUrl = src.mapsUrl, a.lat = src.lat, a.lon = src.lon, a.address = src.address,
    a.placeStatus = coalesce(src.placeStatus, 'unplaced'), a.cover = src.cover
FOREACH (x IN CASE WHEN src.catalogue = true THEN [1] ELSE [] END |
  SET a.costCad = CASE WHEN $userId IS NULL OR coalesce(src.edited, false) = false THEN src.costCad ELSE null END,
      a.category = src.category, a.nameLocal = src.nameLocal, a.phone = src.phone,
      a.openingHours = src.openingHours, a.wikidataQid = src.wikidataQid, a.sources = src.sources,
      a.summary = src.summary, a.summaryAi = src.summaryAi, a.aiLabel = src.aiLabel, a.enrichTags = src.enrichTags,
      a.durationMin = src.durationMin, a.bestTime = src.bestTime, a.indoor = src.indoor, a.priceLevel = src.priceLevel,
      a.goodFor = src.goodFor, a.displayName = src.displayName, a.genericName = src.genericName,
      a.enrichModel = src.enrichModel, a.enrichedAt = src.enrichedAt)
CREATE (a)-[:IN]->(c)
CREATE (a)-[:FOR]->(t)
WITH a, src
OPTIONAL MATCH (src)-[:TAGGED]->(tg:Tag)
WITH a, collect(tg) AS tags
FOREACH (tg IN tags | MERGE (a)-[:TAGGED]->(tg))
RETURN count(a) AS ideas
