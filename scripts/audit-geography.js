#!/usr/bin/env node
'use strict';

// Global source-coverage audit for all country/territory features in the atlas basemap.
// Checks metadata availability for ADM1–ADM3 without downloading polygon files.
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

async function checkLevel(code, level) {
  const url = API_ROOT + '/' + code + '/' + level + '/';
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await getJSON(url);
    if (result.ok) {
      const metadata = result.body;
      const geometryURL = metadata && (metadata.simplifiedGeometryGeoJSON || metadata.gjDownloadURL);
      return {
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
    }
    last = result;
    if (result.status === 404) break;
    await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
  }
  return { available: false, status: last && last.status || null, error: last && last.error || null };
}

async function main() {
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
    for (const level of LEVELS) levels[level] = await checkLevel(country.iso3, level);
    return { ...country, levels };
  });

  const report = {
    generatedAt: new Date().toISOString(),
    source: { countries: COUNTRIES_URL, boundaries: API_ROOT },
    methodology: 'Metadata-only availability check for ADM1–ADM3; polygon files are not downloaded.',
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

  const outDir = path.resolve(process.argv[2] || 'artifacts');
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, 'geography-coverage.json'), JSON.stringify(report, null, 2));
  const csvRows = ['country,iso3,adm1,adm2,adm3,adm1_source,adm1_year'];
  for (const item of results) {
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    csvRows.push([
      quote(item.name), item.iso3,
      ...LEVELS.map(level => item.levels[level].available ? 'yes' : 'no'),
      quote(item.levels.ADM1.source), quote(item.levels.ADM1.year)
    ].join(','));
  }
  await fs.writeFile(path.join(outDir, 'geography-coverage.csv'), csvRows.join('\n') + '\n');
  console.log(JSON.stringify(report.totals, null, 2));
  console.log('Detailed report: ' + path.join(outDir, 'geography-coverage.json'));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
