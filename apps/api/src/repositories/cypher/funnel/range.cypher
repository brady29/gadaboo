MATCH (c:FunnelCount)
WHERE c.day >= $from AND c.day <= $to
RETURN c.day AS day, c.step AS step, c.count AS count
ORDER BY day DESC
