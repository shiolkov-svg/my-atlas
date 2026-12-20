import test from "node:test";
import assert from "node:assert/strict";
import { regionMatchesFeature, countryMatchesFeature } from "./map-geography.js";

test("matches accented and punctuation variants of international region names", () => {
  const region = { names: { local: "Ile-de-France", international: "Île-de-France", aliases: [] } };
  const feature = { properties: { shapeName: "Île-de-France" } };
  assert.equal(regionMatchesFeature(region, feature), true);
});

test("matches common transliteration variants in administrative names", () => {
  const region = { names: { local: "Samarqand Region", international: "Samarqand", aliases: [] } };
  const feature = { properties: { shapeName: "Samarkand" } };
  assert.equal(regionMatchesFeature(region, feature), true);
});

test("does not match unrelated or short similar region names", () => {
  const region = { names: { local: "Samarkand", international: "", aliases: [] } };
  assert.equal(regionMatchesFeature(region, { properties: { shapeName: "Samara" } }), false);
  assert.equal(regionMatchesFeature(region, { properties: { shapeName: "Bukhara" } }), false);
});

test("country ISO code remains authoritative across localized names", () => {
  const country = { countryCode: "FR", names: { local: "Франция", international: "France", aliases: [] } };
  const feature = { properties: { ISO_A2: "FR", ADMIN: "France" } };
  assert.equal(countryMatchesFeature(country, feature, "ru"), true);
});

test("skips invalid Natural Earth ISO sentinels and falls back to valid ADM codes", async () => {
  const { countryIso2FromFeature, countryIso3FromFeature } = await import("./map-geography.js");
  const feature = { properties: {
    ISO_A2_EH: "-99", ISO_A2: "US",
    ISO_A3_EH: "-99", ISO_A3: "-99", ADM0_A3: "USA"
  } };
  assert.equal(countryIso2FromFeature(feature), "US");
  assert.equal(countryIso3FromFeature(feature), "USA");
});

test("uses ADM0_ISO and sovereign codes when primary fields are absent", async () => {
  const { countryIso3FromFeature } = await import("./map-geography.js");
  assert.equal(countryIso3FromFeature({properties:{ADM0_ISO:"DEU"}}), "DEU");
  assert.equal(countryIso3FromFeature({properties:{SOV_A3:"RUS"}}), "RUS");
});
