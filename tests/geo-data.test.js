const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function makeGeoModule({ responses, storage = {} }) {
  const calls = [];
  const localStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null; },
    setItem(key, value) { storage[key] = value; }
  };
  const fetch = async url => {
    calls.push(url);
    const value = responses.shift();
    if (!value) throw new Error('Unexpected fetch: ' + url);
    return { ok: value.ok !== false, status: value.status || 200, json: async () => value.body };
  };
  const window = {};
  const context = { window, localStorage, fetch, Map, String, Array, Object, JSON, Error, Promise };
  vm.runInNewContext(fs.readFileSync('geo-data.js', 'utf8'), context);
  return { api: window.MyAtlasGeo, calls, storage };
}

const sample = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { shapeName: 'Île-de-France', shapeISO: 'FRA-ADM1-1' }, geometry: { type: 'Polygon', coordinates: [] } },
    { type: 'Feature', properties: { shapeName: 'Normandie' }, geometry: { type: 'Polygon', coordinates: [] } }
  ]
};

test('loads a country ADM1 dataset and caches its geometry', async () => {
  const { api, calls, storage } = makeGeoModule({ responses: [
    { body: { simplifiedGeometryGeoJSON: 'https://data.example/fr.geojson', boundarySource: 'test-source', boundaryLicense: 'CC-BY' } },
    { body: sample }
  ] });
  const first = await api.loadADM1('fra');
  const second = await api.loadADM1('FRA');
  assert.equal(first.features.length, 2);
  assert.equal(second.features.length, 2);
  assert.equal(calls.length, 2, 'second call should use memory cache');
  assert.ok(storage['my-atlas-geo-adm1-v2:FRA']);
  assert.equal(first.features[0].properties.__myAtlasName, 'Île-de-France');
  assert.equal(first.features[0].properties.__myAtlasSource, 'test-source');
});

test('loads previously cached geometry without network access', async () => {
  const cached = JSON.stringify(sample);
  const { api, calls } = makeGeoModule({
    responses: [],
    storage: { 'my-atlas-geo-adm1-v2:DEU': cached }
  });
  const result = await api.loadADM1('DEU');
  assert.equal(result.features.length, 2);
  assert.equal(calls.length, 0);
});

test('normalizes names and resolves exact region names', async () => {
  const { api } = makeGeoModule({ responses: [
    { body: { gjDownloadURL: 'https://data.example/fr.geojson' } },
    { body: sample }
  ] });
  const geo = await api.loadADM1('FRA');
  assert.equal(api.norm('Île-de-France'), 'ile de france');
  assert.equal(api.getRegionName(api.findRegion(geo, 'ile de france')), 'Île-de-France');
});

test('rejects ambiguous partial region names', async () => {
  const { api } = makeGeoModule({ responses: [
    { body: { gjDownloadURL: 'https://data.example/fr.geojson' } },
    { body: { type: 'FeatureCollection', features: [
      { properties: { shapeName: 'North District' }, geometry: {} },
      { properties: { shapeName: 'North Coast' }, geometry: {} }
    ] } }
  ] });
  const geo = await api.loadADM1('FRA');
  assert.equal(api.findRegion(geo, 'North'), null);
});

test('rejects invalid country codes before fetching', async () => {
  const { api, calls } = makeGeoModule({ responses: [] });
  await assert.rejects(api.loadADM1('France'), /ISO-3/);
  assert.equal(calls.length, 0);
});

test('rejects invalid GeoJSON payloads', async () => {
  const { api } = makeGeoModule({ responses: [
    { body: { gjDownloadURL: 'https://data.example/fr.geojson' } },
    { body: { type: 'Feature', geometry: {} } }
  ] });
  await assert.rejects(api.loadADM1('FRA'), /Некорректный GeoJSON/);
});

test('maps a city coordinate to its containing administrative region', () => {
  const { api } = makeGeoModule({ responses: [] });
  const collection = { type: 'FeatureCollection', features: [
    { properties: { __myAtlasName: 'Region A' }, geometry: { type: 'Polygon', coordinates: [
      [[0,0],[10,0],[10,10],[0,10],[0,0]]
    ] } }
  ] };
  const matches = api.findRegionsAt(collection, 5, 5);
  assert.equal(matches.length, 1);
  assert.equal(api.getRegionName(matches[0]), 'Region A');
});

test('respects polygon holes when matching coordinates', () => {
  const { api } = makeGeoModule({ responses: [] });
  const collection = { type: 'FeatureCollection', features: [
    { properties: { __myAtlasName: 'Region with lake' }, geometry: { type: 'Polygon', coordinates: [
      [[0,0],[10,0],[10,10],[0,10],[0,0]],
      [[3,3],[7,3],[7,7],[3,7],[3,3]]
    ] } }
  ] };
  assert.equal(api.findRegionsAt(collection, 2, 2).length, 1);
  assert.equal(api.findRegionsAt(collection, 5, 5).length, 0);
});

test('supports multipolygon regions and returns all boundary matches', () => {
  const { api } = makeGeoModule({ responses: [] });
  const square = x => [[x,0],[x+2,0],[x+2,2],[x,2],[x,0]];
  const collection = { type: 'FeatureCollection', features: [
    { properties: { __myAtlasName: 'Island region' }, geometry: { type: 'MultiPolygon', coordinates: [
      [square(0)], [square(10)]
    ] } },
    { properties: { __myAtlasName: 'Overlapping source feature' }, geometry: { type: 'Polygon', coordinates: [
      [[0,0],[2,0],[2,2],[0,2],[0,0]]
    ] } }
  ] };
  assert.equal(api.findRegionsAt(collection, 11, 1).length, 1);
  assert.equal(api.findRegionsAt(collection, 1, 1).length, 2);
});

test('extracts ISO-3 from the current basemap property schema', () => {
  const { api } = makeGeoModule({ responses: [] });
  assert.equal(api.getCountryISO3({ 'ISO3166-1-Alpha-3': 'fra' }), 'FRA');
  assert.equal(api.getCountryISO3({ ISO_A3: 'DEU' }), 'DEU');
  assert.equal(api.getCountryISO3({ 'ISO3166-1-Alpha-3': '-99' }), null);
});

test('extracts ISO-2 for country-scoped geocoding', () => {
  const { api } = makeGeoModule({ responses: [] });
  assert.equal(api.getCountryISO2({ 'ISO3166-1-Alpha-2': 'fr' }), 'FR');
  assert.equal(api.getCountryISO2({ ISO_A2: 'US' }), 'US');
  assert.equal(api.getCountryISO2({ 'ISO3166-1-Alpha-2': '-99' }), null);
});

test('loads ADM2 independently and annotates the administrative level', async () => {
  const { api, calls } = makeGeoModule({ responses: [
    { body: { simplifiedGeometryGeoJSON: 'https://data.example/de-adm2.geojson', boundarySource: 'test-source' } },
    { body: { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { shapeName: 'Berlin District' }, geometry: { type: 'Polygon', coordinates: [] } }
    ] } }
  ] });
  const result = await api.loadAdminLevel('DEU', 'ADM2');
  assert.equal(calls[0], 'https://www.geoboundaries.org/api/current/gbOpen/DEU/ADM2/');
  assert.equal(result.features[0].properties.__myAtlasLevel, 'ADM2');
  assert.equal(api.getRegionName(result.features[0]), 'Berlin District');
});

test('rejects unsupported administrative levels', async () => {
  const { api, calls } = makeGeoModule({ responses: [] });
  await assert.rejects(api.loadAdminLevel('DEU', 'ADM4'), /ADM1–ADM3/);
  assert.equal(calls.length, 0);
});
