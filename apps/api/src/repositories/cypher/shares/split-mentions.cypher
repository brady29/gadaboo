// Splitting a place two trips held: this trip's guides that mention it mention the trip's copy instead, in the graph
// and in their text, where a mention is a link to the idea's id: [@Name](idea:<id>).
MATCH (src:Activity {id: $fromId})
// Neo4j reads without locks: writing first locks src, so a guide saved at the same moment waits for this.
SET src._lock = true
REMOVE src._lock
WITH src
MATCH (g:Guide)-[:FOR]->(:Trip {id: $tripId})
MATCH (g)-[old:MENTIONS]->(src)
// The guide's text is read and written back: lock the guide too, so its author's save at the same moment is not lost.
SET g._lock = true
REMOVE g._lock
WITH g, old
MATCH (a:Activity {id: $toId})
MERGE (g)-[:MENTIONS]->(a)
SET g.bodyMd = replace(g.bodyMd, '(idea:' + $fromId + ')', '(idea:' + $toId + ')')
DELETE old
