/**
 * MY ATLAS 0.4 — explicit geocoding adapter.
 *
 * Search is user-triggered only. This module deliberately has no autocomplete.
 * Provider can be replaced without changing the app's data model or UI.
 */
const DEFAULT_ENDPOINT = "https://nominatim.openstreetmap.org";
const CACHE_KEY = "my-atlas-geocode-cache-v1";
const MIN_INTERVAL_MS = 1100;

const memoryCache = new Map();
let lastRequestAt = 0;

function normalize(value) {
  return String(value || "").trim().toLocaleLowerCase();
}

function readCache(key) {
  if (memoryCache.has(key)) return memoryCache.get(key);
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    if (saved[key]) {
      memoryCache.set(key, saved[key]);
      return saved[key];
    }
  } catch { /* storage may be unavailable */ }
  return null;
}

function writeCache(key, value) {
  memoryCache.set(key, value);
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    saved[key] = value;
    const entries = Object.entries(saved).slice(-250);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* cache is an optimization, not a requirement */ }
}

async function waitForRateLimit() {
  const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastRequestAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
}

function firstAddress(address, keys) {
  for (const key of keys) if (address?.[key]) return address[key];
  return "";
}

function mapResult(item) {
  const a = item.address || {};
  const city = firstAddress(a, ["city", "town", "village", "municipality", "hamlet", "city_district"]);
  const region = firstAddress(a, ["state", "province", "region", "county", "state_district"]);
  const country = a.country || "";
  const names = item.namedetails || {};
  return {
    provider: "nominatim",
    providerId: item.osm_type && item.osm_id ? `${item.osm_type}:${item.osm_id}` : null,
    displayName: item.display_name || "",
    names: {
      local: names.name || item.name || city || item.display_name || "",
      international: names["name:en"] || names.int_name || "",
      aliases: [names["name:ru"], names["name:en"], names.alt_name].filter(Boolean)
    },
    country,
    countryCode: a.country_code ? a.country_code.toUpperCase() : null,
    region,
    city,
    coordinates: {
      lat: Number(item.lat),
      lon: Number(item.lon)
    },
    category: item.type || item.class || "",
    importance: Number(item.importance || 0)
  };
}

export function createNominatimProvider({
  endpoint = DEFAULT_ENDPOINT,
  fetchImpl = globalThis.fetch,
  language = "ru,en",
  timeoutMs = 12000
} = {}) {
  if (typeof fetchImpl !== "function") throw new Error("Fetch is unavailable");
  const base = endpoint.replace(/\/+$/, "");

  return {
    id: "nominatim",
    attribution: 'Geocoding data © OpenStreetMap contributors (ODbL)',

    async searchCity({ query, countryCode = "", signal } = {}) {
      const q = String(query || "").trim();
      if (q.length < 2) throw new Error("Введите название города");
      const cacheKey = [base, normalize(q), countryCode.toLowerCase(), language].join("|");
      const cached = readCache(cacheKey);
      if (cached) return cached;

      await waitForRateLimit();
      const url = new URL(base + "/search");
      url.searchParams.set("q", q);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("namedetails", "1");
      url.searchParams.set("limit", "8");
      url.searchParams.set("accept-language", language);
      if (/^[a-z]{2}$/i.test(countryCode)) {
        url.searchParams.set("countrycodes", countryCode.toLowerCase());
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener("abort", () => controller.abort(), { once: true });
      }
      try {
        const response = await fetchImpl(url.toString(), {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
          credentials: "omit"
        });
        if (!response.ok) {
          if (response.status === 429) throw new Error("Сервис поиска просит подождать. Попробуйте позже.");
          throw new Error(`Ошибка геопоиска: HTTP ${response.status}`);
        }
        const payload = await response.json();
        if (!Array.isArray(payload)) throw new Error("Сервис вернул неожиданный ответ");
        const results = payload.map(mapResult).filter(x =>
          Number.isFinite(x.coordinates.lat) && Number.isFinite(x.coordinates.lon));
        writeCache(cacheKey, results);
        return results;
      } finally {
        clearTimeout(timeout);
      }
    }
  };
}

/** User confirms a result; caller can then create/update a city entity. */
export function toCityEntityFields(result, parentCountryId = null) {
  if (!result || !result.coordinates ||
      !Number.isFinite(result.coordinates.lat) || !Number.isFinite(result.coordinates.lon)) {
    throw new Error("Invalid geocoding result");
  }
  return {
    type: "city",
    parentId: parentCountryId,
    names: result.names,
    countryCode: result.countryCode,
    coordinates: { lat: result.coordinates.lat, lon: result.coordinates.lon },
    source: result.provider
  };
}
