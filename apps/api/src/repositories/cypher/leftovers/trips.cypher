// How many trips there are: none means this is the wrong database, or an empty one.
MATCH (t:Trip)
RETURN count(t) AS n
