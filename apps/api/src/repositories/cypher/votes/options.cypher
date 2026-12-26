// The trip's poll options with each member's answer (the server decides what of that anyone sees).
MATCH (o:GroupOption)-[:FOR]->(t:Trip {id: $tripId})
OPTIONAL MATCH (c:City {code: o.cityCode})-[:IN]->(k:Country)
OPTIONAL MATCH (u:User)-[r:ANSWERED]->(o)
WITH o, c, k, collect({userId: u.id, answer: r.answer}) AS answers
RETURN o.id AS id, o.poll AS poll, o.dateFrom AS dateFrom, o.dateTo AS dateTo, c.code AS cityCode, c.name AS cityName, k.name AS countryName, answers
ORDER BY o.dateFrom, o.createdAt
