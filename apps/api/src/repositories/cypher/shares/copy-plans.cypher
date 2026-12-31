// Plan the new trip's copies at its new stops, on the same day of the stop and at the same time. Only ever the new
// trip's own ideas: a plan never reaches into another trip's library.
MATCH (t:Trip {id: $tripId})
UNWIND $plans AS p
MATCH (s:Stop {id: p.stopId}), (a:Activity {id: p.activityId})-[:FOR]->(t)
MERGE (s)-[pl:PLANS]->(a)
SET pl.day = p.day, pl.startTime = p.startTime, pl.durationMin = p.durationMin
RETURN count(pl) AS plans
