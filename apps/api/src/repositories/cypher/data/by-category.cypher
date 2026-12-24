// Listed catalogue places of each kind, for the Data page.
// A trip's own looked-up ideas are catalogue places too; their ids ("cat-wd-...") have a second hyphen, which a bundle's
// ("cat-" and hex) never has. This answer is public, so they stay out: they would name the towns on a private trip.
MATCH (a:Activity)
WHERE a.catalogue = true AND NOT substring(coalesce(a.catalogueId, a.id), 4) CONTAINS '-' AND coalesce(a.listed, true) = true AND coalesce(a.hidden, false) = false
RETURN coalesce(a.category, 'other') AS category, count(a) AS n
ORDER BY n DESC, category
