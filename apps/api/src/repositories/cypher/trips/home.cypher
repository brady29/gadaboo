// Where the group sets off from: its country and time zone, when the trip's home is a known city.
MATCH (t:Trip {id: $tripId})
OPTIONAL MATCH (c:City {code: t.homeCityCode})-[:IN]->(k:Country)
RETURN t.homeCity AS name, k.iso AS iso, coalesce(c.tz, k.tz) AS tz
