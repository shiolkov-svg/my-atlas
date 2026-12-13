import test from "node:test";
import assert from "node:assert/strict";
import { createNominatimProvider } from "../geo-search.js";

const response = payload => ({
  ok: true,
  status: 200,
  json: async () => payload
});

test("region and city searches use separate cache entries", async () => {
  const calls = [];
  const provider = createNominatimProvider({
    endpoint: "https://nominatim.example",
    fetchImpl: async url => {
      calls.push(new URL(url));
      return response([{
        place_id: calls.length,
        osm_type: "relation",
        osm_id: calls.length,
        name: calls.length === 1 ? "Samara" : "Samara Oblast",
        display_name: calls.length === 1 ? "Samara, Russia" : "Samara Oblast, Russia",
        lat: "53.2", lon: "50.1",
        address: { city: "Samara", state: "Samara Oblast", country: "Russia", country_code: "ru" },
        namedetails: { name: calls.length === 1 ? "Samara" : "Samara Oblast" }
      }]);
    }
  });

  await provider.searchCity({ query: "MYATLAS-CACHE-TEST-REGION" });
  await provider.searchRegion({ query: "MYATLAS-CACHE-TEST-REGION" });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get("q"), "MYATLAS-CACHE-TEST-REGION");
  assert.equal(calls[0].searchParams.get("state"), null);
  assert.equal(calls[1].searchParams.get("q"), "MYATLAS-CACHE-TEST-REGION");
  assert.equal(calls[1].searchParams.get("featureType"), "state");
});

test("region search falls back to general search when state filter returns no results", async () => {
  const calls = [];
  const provider = createNominatimProvider({
    endpoint: "https://nominatim.example",
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      if (parsed.searchParams.get("featureType") === "state") return response([]);
      return response([{
        place_id: 7, osm_type: "relation", osm_id: 7,
        name: "Samara Oblast", display_name: "Samara Oblast, Russia",
        lat: "53.2", lon: "50.1",
        address: { state: "Samara Oblast", country: "Russia", country_code: "ru" },
        namedetails: { name: "Samara Oblast" }
      }]);
    }
  });

  const results = await provider.searchRegion({ query: "MYATLAS-REGION-FALLBACK-TEST" });

  assert.equal(calls.length, 2);
  assert.equal(results.length, 1);
  assert.equal(results[0].country, "Russia");
  assert.equal(results[0].countryCode, "RU");
  assert.equal(calls[0].searchParams.get("featureType"), "state");
  assert.equal(calls[1].searchParams.get("featureType"), null);
  assert.equal(calls[1].searchParams.get("q"), "MYATLAS-REGION-FALLBACK-TEST");
});
