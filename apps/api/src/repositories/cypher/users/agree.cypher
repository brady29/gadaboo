// Which version of the terms and privacy pages someone agreed to, and when.
MATCH (u:User {id: $id})
SET u.agreedVersion = $version, u.agreedAt = $now
RETURN u.id AS id, u.name AS name, u.email AS email, u.username AS username, u.guest AS guest, u.createdAt AS createdAt, u.agreedVersion AS agreedVersion
