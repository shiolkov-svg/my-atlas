const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectGeometry, iso3 } = require('../scripts/audit-geography');

function feature(name, coordinates, type = 'Polygon') {
  return {
    type: 'Feature',
    properties: { shapeName: name },
    geometry: { type, coordinates }
  };
}

test('accepts a valid polygon and multipolygon FeatureCollection', () => {
  const ring = [[0,0],[2,0],[2,2],[0,2],[0,0]];
  const result = inspectGeometry({
    type: 'FeatureCollection',
    features: [
      feature('Region A', [ring]),
      feature('Island group', [[ring], [ring]], 'MultiPolygon')
    ]
  });
  assert.equal(result.validFeatureCollection, true);
  assert.equal(result.featureCount, 2);
  assert.equal(result.polygonCount, 1);
  assert.equal(result.multipolygonCount, 1);
  assert.equal(result.coordinatePairs, 15);
  assert.equal(result.invalidCoordinatePairs, 0);
  assert.equal(result.invalidGeometry, 0);
  assert.equal(result.invalidRings, 0);
  assert.equal(result.unclosedRings, 0);
});

test('detects missing names, empty and missing geometries', () => {
  const result = inspectGeometry({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: {}, geometry: null },
      feature('', []),
      feature('Empty ring', [[]])
    ]
  });
  assert.equal(result.missingNames, 2);
  assert.equal(result.missingGeometry, 1);
  assert.equal(result.emptyGeometry, 1);
  assert.equal(result.invalidRings, 1);
});

test('detects out-of-range coordinates and unclosed rings', () => {
  const result = inspectGeometry({
    type: 'FeatureCollection',
    features: [
      feature('Bad coordinates', [[[181,0],[2,0],[2,2],[0,2],[181,0]]]),
      feature('Unclosed', [[[0,0],[2,0],[2,2],[0,2]]])
    ]
  });
  assert.equal(result.invalidCoordinatePairs, 2);
  assert.equal(result.unclosedRings, 1);
});

test('rejects malformed FeatureCollections and unsupported geometry types', () => {
  assert.equal(inspectGeometry({ type: 'Feature', geometry: {} }).validFeatureCollection, false);
  const result = inspectGeometry({
    type: 'FeatureCollection',
    features: [feature('Unknown', [], 'CircularString')]
  });
  assert.equal(result.invalidGeometry, 1);
});

test('normalizes ISO-3 candidates and ignores placeholder values', () => {
  assert.equal(iso3({ 'ISO3166-1-Alpha-3': 'fra' }), 'FRA');
  assert.equal(iso3({ ISO_A3: '-99', ADM0_A3: 'DEU' }), 'DEU');
  assert.equal(iso3({ ISO_A3: '-99' }), null);
});
