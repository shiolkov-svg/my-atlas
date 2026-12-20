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
