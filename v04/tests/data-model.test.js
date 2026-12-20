import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyAtlas, createEntity, addNote, updateNote, removeNote, removeEntity,
  migrateV3ToV4, validateAtlas, exportAtlas, importAtlas
} from "../data-model.js";
import { t, getDisplayName } from "../i18n.js";

test("fresh atlas starts empty and has schema version 4", () => {
  const atlas = emptyAtlas();
  assert.equal(atlas.schemaVersion, 4);
  assert.deepEqual(atlas.entities, []);
  assert.deepEqual(atlas.trips, []);
});

test("notes can be added, edited and removed independently", () => {
  const atlas = emptyAtlas();
  const city = createEntity("city", { name: "Tallinn" });
  atlas.entities.push(city);
  addNote(atlas, city.id, "Старый город и море");
  assert.equal(city.notes.length, 1);
  const noteId = city.notes[0].id;
  updateNote(atlas, city.id, noteId, { text: "Старый город, море и узкие улицы" });
  assert.equal(city.notes[0].text, "Старый город, море и узкие улицы");
  removeNote(atlas, city.id, noteId);
  assert.equal(city.notes.length, 0);
});

test("a country can exist without being marked visited", () => {
  const country = createEntity("country", { name: "Estonia" });
  assert.equal(country.status, "none");
});

test("v3 migration links country, region, city and place", () => {
  const atlas = migrateV3ToV4({ version: 3, places: [{
    id: "legacy-1", name: "Town Hall", country: "Estonia",
    countryCode: "EE", region: "Harju County", city: "Tallinn",
    type: "place", date: "2020-06-01", note: "Впечатление"
  }] });
  const country = atlas.entities.find(x => x.type === "country");
  const region = atlas.entities.find(x => x.type === "region");
  const city = atlas.entities.find(x => x.type === "city");
  const place = atlas.entities.find(x => x.type === "place");
  assert.equal(region.parentId, country.id);
  assert.equal(city.parentId, region.id);
  assert.equal(place.parentId, city.id);
  assert.equal(place.notes[0].text, "Впечатление");
  assert.equal(country.status, "none");
});

test("export/import round trip validates", () => {
  const atlas = emptyAtlas();
  atlas.entities.push(createEntity("country", { name: "Lithuania" }));
  const restored = importAtlas(exportAtlas(atlas));
  assert.equal(restored.entities[0].names.local, "Lithuania");
});

test("validation rejects missing parent IDs", () => {
  const atlas = emptyAtlas();
  atlas.entities.push(createEntity("city", { name: "Tartu", parentId: "missing" }));
  assert.throws(() => validateAtlas(atlas), /Missing parent/);
});

test("localization and geographic names are independent", () => {
  assert.equal(t("cities", "en"), "Cities");
  assert.equal(t("cities", "ru"), "Города");
  assert.equal(getDisplayName({ local: "Самара", international: "Samara" }, "auto", "ru"), "Самара");
  assert.equal(getDisplayName({ local: "Самара", international: "Samara" }, "auto", "en"), "Samara");
});

test("validation enforces the geographic parent hierarchy", () => {
  const atlas = emptyAtlas();
  const country = createEntity("country", { name: "Estonia" });
  const city = createEntity("city", { name: "Tallinn", parentId: country.id });
  atlas.entities.push(country, city);
  assert.doesNotThrow(() => validateAtlas(atlas));
  const invalid = emptyAtlas();
  const parentPlace = createEntity("place", { name: "Museum", parentId: country.id });
  const invalidRegion = createEntity("region", { name: "Harju", parentId: parentPlace.id });
  invalid.entities.push(country, parentPlace, invalidRegion);
  assert.throws(() => validateAtlas(invalid), /Invalid parent type/);
});

test("validation rejects invalid parent types that could create circular relationships", () => {
  const atlas = emptyAtlas();
  const country = createEntity("country", { name: "Estonia" });
  const city = createEntity("city", { name: "Tallinn", parentId: country.id });
  country.parentId = city.id;
  atlas.entities.push(country, city);
  assert.throws(() => validateAtlas(atlas), /Invalid parent type/);
});

test("legacy non-ISO country labels are not treated as country codes", () => {
  const atlas = migrateV3ToV4({ version: 3, places: [{
    name: "Paris", country: "France", countryCode: "France", type: "place"
  }] });
  const country = atlas.entities.find(x => x.type === "country");
  assert.equal(country.countryCode, null);
});

test("removing a parent removes its nested geographic entities but preserves unrelated records", () => {
  const atlas = emptyAtlas();
  const country = createEntity("country", { name: "France" });
  const region = createEntity("region", { name: "Île-de-France", parentId: country.id });
  const city = createEntity("city", { name: "Paris", parentId: region.id });
  const place = createEntity("place", { name: "Louvre", parentId: city.id });
  const other = createEntity("country", { name: "Italy" });
  atlas.entities.push(country, region, city, place, other);
  const removed = removeEntity(atlas, region.id);
  assert.equal(removed.length, 3);
  assert.deepEqual(atlas.entities.map(x => x.id), [country.id, other.id]);
  assert.doesNotThrow(() => validateAtlas(atlas));
});

test("removing a missing entity is rejected", () => {
  const atlas = emptyAtlas();
  assert.throws(() => removeEntity(atlas, "missing"), /Entity not found/);
});
