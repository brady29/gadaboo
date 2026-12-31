// One more of a step on a UTC day. A count only: nothing about who.
MERGE (c:FunnelCount {id: $day + '|' + $step})
ON CREATE SET c.day = $day, c.step = $step, c.count = 0
SET c.count = c.count + 1
RETURN c.count AS count
