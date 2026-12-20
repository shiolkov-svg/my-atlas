/**
 * MY ATLAS 0.4 — canonical data model.
 * Pure functions; no DOM or storage access.
 */
export const SCHEMA_VERSION = 4;
export const ENTITY_TYPES = Object.freeze(["country", "region", "city", "place"]);
export const ENTITY_STATUSES = Object.freeze(["none", "visited", "wishlist"]);

const now = () => new Date().toISOString();
const makeId = () => globalThis.crypto?.randomUUID?.() ??
  `ma-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function emptyAtlas() {
  return { app: "MY ATLAS", schemaVersion: SCHEMA_VERSION, createdAt: now(),
    updatedAt: now(), preferences: { interfaceLanguage: "ru", nameDisplay: "auto" },
    entities: [], trips: [] };
}

export function normalizeNames(input = {}) {
  const names = typeof input === "string" ? { local: input } : input;
  return {
    local: String(names.local ?? names.native ?? names.ru ?? "").trim(),
    international: String(names.international ?? names.en ?? "").trim(),
    aliases: [...new Set((Array.isArray(names.aliases) ? names.aliases : [])
      .map(x => String(x).trim()).filter(Boolean))]
  };
}

export function createEntity(type, fields = {}) {
  if (!ENTITY_TYPES.includes(type)) throw new Error("Unknown entity type");
  const status = ENTITY_STATUSES.includes(fields.status) ? fields.status : "none";
  const entity = {
    id: fields.id || makeId(), type,
    parentId: fields.parentId || null,
    names: normalizeNames(fields.names ?? fields.name ?? ""),
    countryCode: fields.countryCode || null,
    coordinates: fields.coordinates && Number.isFinite(fields.coordinates.lat) &&
      Number.isFinite(fields.coordinates.lon) ? {
        lat: fields.coordinates.lat, lon: fields.coordinates.lon
      } : null,
    status,
    visitDates: [...new Set((fields.visitDates || (fields.visitDate ? [fields.visitDate] : []))
      .filter(Boolean))].sort(),
    notes: Array.isArray(fields.notes) ? fields.notes.map(normalizeNote) : [],
    source: fields.source || "manual",
    createdAt: fields.createdAt || now(), updatedAt: now()
  };
  return entity;
}

export function normalizeNote(note = {}) {
  return {
    id: note.id || makeId(),
    text: String(note.text || "").trim(),
    createdAt: note.createdAt || now(),
    updatedAt: note.updatedAt || now(),
    eventDate: note.eventDate || null
  };
}

export function addNote(atlas, entityId, text, eventDate = null) {
  const value = String(text || "").trim();
  if (!value) throw new Error("Note cannot be empty");
  const entity = atlas.entities.find(x => x.id === entityId);
  if (!entity) throw new Error("Entity not found");
  entity.notes.push(normalizeNote({ text: value, eventDate }));
  entity.updatedAt = now();
  atlas.updatedAt = now();
  return atlas;
}

export function updateNote(atlas, entityId, noteId, changes = {}) {
  const entity = atlas.entities.find(x => x.id === entityId);
  const note = entity?.notes.find(x => x.id === noteId);
  if (!note) throw new Error("Note not found");
  if (changes.text !== undefined) note.text = String(changes.text).trim();
  if (changes.eventDate !== undefined) note.eventDate = changes.eventDate || null;
  note.updatedAt = now(); entity.updatedAt = now(); atlas.updatedAt = now();
  return atlas;
}

export function removeEntity(atlas, entityId) {\n  const target = atlas.entities.find(x => x.id === entityId);\n  if (!target) throw new Error("Entity not found");\n  const removed = new Set([entityId]);\n  let changed = true;\n  while (changed) {\n    changed = false;\n    for (const entity of atlas.entities) {\n      if (entity.parentId && removed.has(entity.parentId) && !removed.has(entity.id)) {\n        removed.add(entity.id); changed = true;\n      }\n    }\n  }\n  atlas.entities = atlas.entities.filter(entity => !removed.has(entity.id));\n  atlas.updatedAt = now();\n  return [...removed];\n}\n\nexport function removeNote(atlas, entityId, noteId) {
  const entity = atlas.entities.find(x => x.id === entityId);
  if (!entity) throw new Error("Entity not found");
  entity.notes = entity.notes.filter(x => x.id !== noteId);
  entity.updatedAt = now(); atlas.updatedAt = now();
  return atlas;
}

/** Convert the v3 flat places list to the v4 linked entity model. */
export function migrateV3ToV4(legacy) {
  if (!legacy || !Array.isArray(legacy.places)) throw new Error("Invalid v3 backup");
  const atlas = emptyAtlas();
  const countries = new Map(), regions = new Map(), cities = new Map();
  const key = (...parts) => parts.map(x => String(x || "").trim().toLocaleLowerCase()).join("|");
  const add = (map, k, type, fields) => {
    if (!map.has(k)) {
      const entity = createEntity(type, fields);
      map.set(k, entity); atlas.entities.push(entity);
    }
    return map.get(k);
  };

  for (const old of legacy.places) {
    const countryName = String(old.country || "").trim();
    const countryKey = key(old.countryCode, countryName);
    let country = null;
    if (countryName) country = add(countries, countryKey, "country", {
      name: countryName, countryCode: /^[A-Z]{2}$/i.test(String(old.countryCode || "")) ? String(old.countryCode).toUpperCase() : null, status: "none"
    });

    let parent = country;
    const regionName = String(old.region || (old.type === "region" ? old.name : "")).trim();
    if (regionName) {
      const region = add(regions, key(countryKey, regionName), "region", {
        name: regionName, parentId: country?.id || null, countryCode: /^[A-Z]{2}$/i.test(String(old.countryCode || "")) ? String(old.countryCode).toUpperCase() : null
      });
      parent = region;
    }

    const cityName = String(old.city || (old.type === "city" ? old.name : "")).trim();
    if (cityName) {
      const city = add(cities, key(countryKey, cityName), "city", {
        name: cityName, parentId: parent?.id || country?.id || null,
        countryCode: /^[A-Z]{2}$/i.test(String(old.countryCode || "")) ? String(old.countryCode).toUpperCase() : null
      });
      parent = city;
    }

    if (old.type === "city" && cityName) {
      const city = cities.get(key(countryKey, cityName));
      city.status = "visited";
      if (old.date && !city.visitDates.includes(old.date)) city.visitDates.push(old.date);
      if (old.note) city.notes.push(normalizeNote({ text: old.note, eventDate: old.date || null }));
      continue;
    }
    if (old.type === "region" && regionName && old.name === regionName) {
      const region = regions.get(key(countryKey, regionName));
      region.status = "visited";
      if (old.date && !region.visitDates.includes(old.date)) region.visitDates.push(old.date);
      if (old.note) region.notes.push(normalizeNote({ text: old.note, eventDate: old.date || null }));
      continue;
    }

    if (old.name && old.type === "place") {
      atlas.entities.push(createEntity("place", {
        name: old.name, parentId: parent?.id || country?.id || null,
        countryCode: /^[A-Z]{2}$/i.test(String(old.countryCode || "")) ? String(old.countryCode).toUpperCase() : null, status: "visited",
        visitDate: old.date || null,
        notes: old.note ? [normalizeNote({ text: old.note, eventDate: old.date || null })] : []
      }));
    }
  }
  atlas.updatedAt = now();
  return atlas;
}

export function validateAtlas(value) {
  if (!value || value.app !== "MY ATLAS" || value.schemaVersion !== SCHEMA_VERSION ||
      !Array.isArray(value.entities) || !Array.isArray(value.trips)) {
    throw new Error("This is not a MY ATLAS v4 backup");
  }
  const ids = new Set();
  for (const entity of value.entities) {
    if (!entity.id || ids.has(entity.id) || !ENTITY_TYPES.includes(entity.type))
      throw new Error("Invalid or duplicate entity");
    if (!ENTITY_STATUSES.includes(entity.status)) throw new Error("Invalid entity status");
    ids.add(entity.id);
    if (!Array.isArray(entity.notes) || !Array.isArray(entity.visitDates))
      throw new Error("Invalid entity structure");
  }
  const byId = new Map(value.entities.map(entity => [entity.id, entity]));
  const allowedParents = {
    country: [],
    region: ["country"],
    city: ["country", "region"],
    place: ["country", "region", "city"]
  };
  for (const entity of value.entities) {
    if (entity.parentId && !ids.has(entity.parentId)) throw new Error("Missing parent entity");
    if (entity.parentId) {
      const parent = byId.get(entity.parentId);
      if (!allowedParents[entity.type].includes(parent.type)) throw new Error("Invalid parent type");
    }
    const seen = new Set([entity.id]);
    let parentId = entity.parentId;
    while (parentId) {
      if (seen.has(parentId)) throw new Error("Circular parent relationship");
      seen.add(parentId);
      parentId = byId.get(parentId)?.parentId || null;
    }
  }
  return value;
}

export function exportAtlas(atlas) {
  validateAtlas(atlas);
  return JSON.stringify({ ...atlas, exportedAt: now() }, null, 2);
}

export function importAtlas(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (parsed.schemaVersion === 3 || parsed.version === 3) return migrateV3ToV4(parsed);
  return validateAtlas(parsed);
}
