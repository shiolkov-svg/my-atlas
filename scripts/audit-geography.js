#!/usr/bin/env node
'use strict';

// Global source-coverage audit for all country/territory features in the atlas basemap.
// Checks metadata availability and, when requested, structural integrity of every available ADM1–ADM3 GeoJSON.
const fs = require('node:fs/promises');
const path = require('node:path');

const COUNTRIES_URL = 'https://raw.githubusercontent.com/datasets/geo-countries/main/data/countries.geojson';
const API_ROOT = 'https://www.geoboundaries.org/api/current/gbOpen';
const LEVELS = ['ADM1', 'ADM2', 'ADM3'];
const CONCURRENCY = 4;
const TIMEOUT_MS = 20000;

function iso3(properties = {}) {
  const candidates = [properties['ISO3166-1-Alpha-3'], properties.ISO_A3, properties.ADM0_A3, properties.iso_a3, properties.ISO_A3_EH, properties.SOV_A3];
  return candidates.map(v => String(v || '').trim().toUpperCase())
    .find(v => /^[A-Z]{3}$/.test(v) && v !== '-99') || null;
}

async function getJSON(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'MY-ATLAS-geography-audit/1.0' } });
    if (!response.ok) return { ok: false, status: response.status };
    return { ok: true, body: await response.json() };
  } catch (error) {
    return { ok: false, error: error.name === 'AbortError' ? 'timeout' : error.message };
  } finally {
    clearTimeout(timer);
  }
}

async function mapLimit(items, limit, worker) {
  const output = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      output[index] = await worker(items[index], index);
    }
  }));
  return output;
}

function inspectGeometry(geo) {
  const stats = { featureCount:0, polygonCount:0, multipolygonCount:0, otherGeometryCount:0,
    missingGeometry:0, missingNames:0, coordinatePairs:0, invalidCoordinatePairs:0,
    unclosedRings:0, invalidCoordinateSamples:[] };
  const walk = value => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === 'number' && typeof value[1] === 'number') {
      stats.coordinatePairs++;
      if (!Number.isFinite(value[0]) || !Number.isFinite(value[1]) ||
          value[0] < -180.000001 || value[0] > 180.000001 || value[1] < -90.000001 || value[1] > 90.000001) {
        stats.invalidCoordinatePairs++;
        if (stats.invalidCoordinateSamples.length < 8) stats.invalidCoordinateSamples.push(value.slice(0, 2));
      }
      return;
    }
    value.forEach(walk);
  };
  if (!geo || geo.type !== 'FeatureCollection' || !Array.isArray(geo.features)) {
    return { validFeatureCollection:false, ...stats };
  }
  stats.featureCount = geo.features.length;
  for (const feature of geo.features) {
    const geometry = feature && feature.geometry;
    if (!geometry || !Array.isArray(geometry.coordinates)) {
      stats.missingGeometry++;
      continue;
    }
    if (geometry.type === 'Polygon') stats.polygonCount++;
    else if (geometry.type === 'MultiPolygon') stats.multipolygonCount++;
    else stats.otherGeometryCount++;
    const properties = feature.properties || {};
    if (!(properties.shapeName || properties.shapeNameAlt || properties.NAME_1 || properties.name)) {
      stats.missingNames++;
    }
    walk(geometry.coordinates);
    const checkRing = ring => {
      if (!Array.isArray(ring) || ring.length < 4) { stats.unclosedRings++; return; }
      const first = ring[0], last = ring[ring.length - 1];
      if (!Array.isArray(first) || !Array.isArray(last) ||
          Math.abs(first[0] - last[0]) > 1e-8 || Math.abs(first[1] - last[1]) > 1e-8) stats.unclosedRings++;
    };
    if (geometry.type === 'Polygon') geometry.coordinates.forEach(checkRing);
    if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach(polygon => polygon.forEach(checkRing));
  }
  return { validFeatureCollection:true, ...stats };
}

async function checkLevel(code, level, includeGeometry = false) {
  const url = API_ROOT + '/' + code + '/' + level + '/';
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await getJSON(url);
    if (result.ok) {
      const metadata = result.body;
      const geometryURL = metadata && (metadata.simplifiedGeometryGeoJSON || metadata.gjDownloadURL);
      const record = {
        available: Boolean(geometryURL),
        boundaryID: metadata && metadata.boundaryID || null,
        boundaryName: metadata && metadata.boundaryName || null,
        boundaryType: metadata && metadata.boundaryType || level,
        year: metadata && (metadata.boundaryYearRepresented || metadata.boundaryYear) || null,
        source: metadata && metadata.boundarySource || null,
        license: metadata && metadata.boundaryLicense || null,
        hasGeoJSON: Boolean(geometryURL),
        checkedAt: new Date().toISOString()
      };
      if (includeGeometry && geometryURL) {
        const geometry = await getJSON(geometryURL);
        record.geometryCheck = geometry.ok
          ? inspectGeometry(geometry.body)
          : { downloaded:false, status:geometry.status || null, error:geometry.error || null };
      }
      return record;
    }
    last = result;
    if (result.status === 404) break;
    await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
  }
  return { available: false, status: last && last.status || null, error: last && last.error || null };
}

async function main() {
  const args = process.argv.slice(2);
  const outDirArg = args.find(arg => !arg.startsWith('--')) || 'artifacts';
  const includeGeometry = args.includes('--geometry');
  const source = await getJSON(COUNTRIES_URL);
  if (!source.ok || !source.body || !Array.isArray(source.body.features)) {
    throw new Error('Cannot load the atlas country/territory catalogue: ' + JSON.stringify(source));
  }

  const entries = source.body.features.map(feature => {
    const properties = feature.properties || {};
    return {
      name: properties.ADMIN || properties.name || properties.NAME || 'Unknown territory',
      iso3: iso3(properties)
    };
  });
  const unique = new Map();
  for (const item of entries) {
    if (item.iso3 && !unique.has(item.iso3)) unique.set(item.iso3, item);
  }
  const countries = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
  const results = await mapLimit(countries, CONCURRENCY, async country => {
    const levels = {};
    for (const level of LEVELS) levels[level] = await checkLevel(country.iso3, level, includeGeometry);
    return { ...country, levels };
  });

  const report = {
    generatedAt: new Date().toISOString(),
    source: { countries: COUNTRIES_URL, boundaries: API_ROOT },
    methodology: includeGeometry ? 'Metadata availability for ADM1–ADM3 plus structural validation of every available simplified ADM1–ADM3 GeoJSON.' : 'Metadata-only availability check for ADM1–ADM3; polygon files are not downloaded.',
    totals: {
      basemapFeatures: entries.length,
      uniqueIso3: countries.length,
      withoutIso3: entries.filter(item => !item.iso3).length,
      byLevel: Object.fromEntries(LEVELS.map(level => [level, results.filter(item => item.levels[level].available).length]))
    },
    unmappedBasemapFeatures: source.body.features.filter(feature => !iso3(feature.properties || {})).map(feature => ({
      name: (feature.properties || {}).name || 'Unknown territory',
      iso2: (feature.properties || {})['ISO3166-1-Alpha-2'] || null,
      reason: 'No usable ISO-3 code in the basemap source'
    })),
    countries: results
  };

  const outDir = path.resolve(outDirArg);
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, 'geography-coverage.json'), JSON.stringify(report, null, 2));
  const geometryColumns = LEVELS.flatMap(level => [
    level.toLowerCase() + '_features',
    level.toLowerCase() + '_bad_coordinate_pairs',
    level.toLowerCase() + '_missing_names',
    level.toLowerCase() + '_unclosed_rings',
    level.toLowerCase() + '_geometry_downloaded'
  ]);
  const csvRows = ['country,iso3,adm1,adm2,adm3,' + geometryColumns.join(',')];
  for (const item of results) {
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const geometryValues = LEVELS.flatMap(level => {
      const check = item.levels[level].geometryCheck;
      return check ? [
        check.featureCount ?? '',
        check.invalidCoordinatePairs ?? '',
        check.missingNames ?? '',
        check.unclosedRings ?? '',
        check.validFeatureCollection === true ? 'yes' : 'no'
      ] : ['', '', '', '', ''];
    });
    csvRows.push([
      quote(item.name), item.iso3,
      ...LEVELS.map(level => item.levels[level].available ? 'yes' : 'no'),
      ...geometryValues
    ].map(quote).join(','));
  }
  await fs.writeFile(path.join(outDir, 'geography-coverage.csv'), csvRows.join('\n') + '\n');
  console.log(JSON.stringify(report.totals, null, 2));
  console.log('Detailed report: ' + path.join(outDir, 'geography-coverage.json'));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
