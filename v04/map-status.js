/**
 * MY ATLAS — independent map status rules.
 * A child visit may indicate partial progress on an ancestor, but must never
 * paint the ancestor's entire geographic polygon as visited.
 */
export function hasVisitedDescendant(entities, ancestorId) {
  const byId = new Map(entities.map(entity => [entity.id, entity]));
  return entities.some(entity => {
    if (entity.id === ancestorId || entity.status !== "visited") return false;
    let parentId = entity.parentId;
    const seen = new Set();
    while (parentId && !seen.has(parentId)) {
      if (parentId === ancestorId) return true;
      seen.add(parentId);
      parentId = byId.get(parentId)?.parentId || null;
    }
    return false;
  });
}

export function countryHasVisitedDescendant(entities, countryId) {
  return hasVisitedDescendant(entities, countryId);
}

export function regionHasVisitedDescendant(entities, regionId) {
  return hasVisitedDescendant(entities, regionId);
}
