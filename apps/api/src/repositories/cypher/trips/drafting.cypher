// When a new trip's first route began being laid out; null once it is done, or when there was none to lay out.
MATCH (t:Trip {id: $tripId})
RETURN t.draftingAt AS at
