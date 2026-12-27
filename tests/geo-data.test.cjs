const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadGeoService(fetchImpl = async () => { throw new Error('unexpected fetch'); }) {
  const window = {};
  const store = new Map();
  const context = {
    window,
    fetch: fetchImpl,
    localStorage: {
      getItem: key => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, value)
    },
    console
  };
  vm.runInNewContext(fs.readFileSync('geo-data.js', 'utf8'), context);
  return { geo: window.MyAtlasGeo, store };
}

const square = {
  type: 'Feature',
  properties: { shapeName: 'Test Region' },
  geometry: { type: 'Polygon', coordinates: [[
    [0,0], [10,0], [10,10], [0,10], [0,0]
  ]] }
};

test('country identifiers are normalized from standard GeoJSON properties', () => {
  const { geo } = loadGeoService();
  assert.equal(geo.getCountryISO3({ 'ISO3166-1-Alpha-3': 'fra' }), 'FRA');
  assert.equal(geo.getCountryISO2({ 'ISO3166-1-Alpha-2': 'fr' }), 'FR');
  assert.equal(geo.getCountryISO3({ ISO_A3: '-99' }), null);
});

test('point-in-polygon includes interior and boundary, excludes exterior', () => {
  const { geo } = loadGeoService();
  assert.equal(geo.featureContainsPoint(square, 5, 5), true);
  assert.equal(geo.featureContainsPoint(square, 0, 5), true);
  assert.equal(geo.featureContainsPoint(square, 12, 5), false);
});

test('polygon holes and multipolygons are handled correctly', () => {
  const { geo } = loadGeoService();
  const withHole = {
    ...square,
    geometry: { type: 'Polygon', coordinates: [
      [[0,0],[10,0],[10,10],[0,10],[0,0]],
      [[3,3],[7,3],[7,7],[3,7],[3,3]]
    ]}
  };
  assert.equal(geo.featureContainsPoint(withHole, 2, 2), true);
  assert.equal(geo.featureContainsPoint(withHole, 5, 5), false);
  const multi = {
    type: 'Feature', properties: {},
    geometry: { type: 'MultiPolygon', coordinates: [
      [[[20,20],[30,20],[30,30],[20,30],[20,20]]],
      [[[40,40],[50,40],[50,50],[40,50],[40,40]]]
    ]}
  };
  assert.equal(geo.featureContainsPoint(multi, 45, 45), true);
  assert.equal(geo.featureContainsPoint(multi, 5, 5), false);
});

test('region lookup normalizes accents and resolves unambiguous prefixes only', () => {
  const { geo } = loadGeoService();
  const collection = { type:'FeatureCollection', features:[
    { ...square, properties:{ shapeName:'Île-de-France' } },
    { ...square, properties:{ shapeName:'Normandie' } }
  ]};
  assert.equal(geo.getRegionName(geo.findRegion(collection, 'Ile de France')), 'Île-de-France');
  assert.equal(geo.findRegion(collection, 'No'), collection.features[1]);
  assert.equal(geo.findRegion(collection, 'e'), null);
});

test('ADM loader prefers simplified GeoJSON URL and caches the result', async () => {
  const calls = [];
  const geojson = { type:'FeatureCollection', features:[square] };
  const { geo, store } = loadGeoService(async url => {
    calls.push(url);
    if (url.includes('/api/current/')) return {
      ok:true, json:async () => ({
        simplifiedGeometryGeoJSON:'https://data.example/simplified.geojson',
        gjDownloadURL:'https://data.example/full.geojson'
      })
    };
    return { ok:true, json:async () => geojson };
  });
  const first = await geo.loadADM1('FRA');
  const second = await geo.loadADM1('FRA');
  assert.equal(first.features.length, 1);
  assert.equal(second.features.length, 1);
  assert.equal(calls.length, 2, 'second call should use cache');
  assert.ok(calls[1].includes('simplified.geojson'));
  assert.equal(store.size, 1);
});

test('ADM loader rejects invalid country and unsupported level', async () => {
  const { geo } = loadGeoService();
  await assert.rejects(() => geo.loadADM1('France'), /ISO-3/);
  await assert.rejects(() => geo.loadAdminLevel('FRA', 'ADM4'), /ADM1–ADM3/);
});
