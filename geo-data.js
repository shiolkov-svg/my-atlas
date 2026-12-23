/* MY ATLAS — global administrative geography service.
 * Source: geoBoundaries open administrative boundaries (ADM1).
 * Data is loaded per country on demand and cached locally; no API key.
 */
(() => {
  'use strict';
  const API = 'https://www.geoboundaries.org/api/current/gbOpen/';
  const CACHE_PREFIX = 'my-atlas-geo-adm1-v1:';
  const memory = new Map();

  const norm = value => String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()
    .replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ');

  function countryISO3(value) {
    const code = String(value || '').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(code) && code !== '-99' ? code : null;
  }

  function getCountryISO3(properties = {}) {
    const candidates = [
      properties['ISO3166-1-Alpha-3'], properties.ISO_A3, properties.ADM0_A3,
      properties.iso_a3, properties.ISO_A3_EH, properties.SOV_A3
    ];
    return candidates.map(value => String(value || '').trim().toUpperCase())
      .find(value => /^[A-Z]{3}$/.test(value) && value !== '-99') || null;
  }

  function getCountryISO2(properties = {}) {
    const candidates = [
      properties['ISO3166-1-Alpha-2'], properties.ISO_A2, properties.ISO_A2_EH
    ];
    return candidates.map(value => String(value || '').trim().toUpperCase())
      .find(value => /^[A-Z]{2}$/.test(value) && value !== '-99') || null;
  }

  async function loadADM1(countryCode, options = {}) {
    const code = countryISO3(countryCode);
    if (!code) throw new Error('Для загрузки регионов нужен код страны ISO-3.');
    if (!options.refresh && memory.has(code)) return memory.get(code);

    if (!options.refresh) {
      try {
        const cached = JSON.parse(localStorage.getItem(CACHE_PREFIX + code) || 'null');
        if (cached && cached.type === 'FeatureCollection' && Array.isArray(cached.features)) {
          memory.set(code, cached);
          return cached;
        }
      } catch (_) { /* damaged cache is ignored and rebuilt */ }
    }

    const metaResponse = await fetch(API + code + '/ADM1/');
    if (!metaResponse.ok) throw new Error('Геобаза регионов недоступна для ' + code + ' (HTTP ' + metaResponse.status + ').');
    const metadata = await metaResponse.json();
    const downloadURL = metadata && (metadata.simplifiedGeometryGeoJSON || metadata.gjDownloadURL);
    if (!downloadURL || !/^https:\/\//i.test(downloadURL)) {
      throw new Error('Источник не предоставил GeoJSON для ' + code + '.');
    }
    const geoResponse = await fetch(downloadURL);
    if (!geoResponse.ok) throw new Error('Не удалось загрузить геометрию регионов ' + code + '.');
    const geo = await geoResponse.json();
    if (!geo || geo.type !== 'FeatureCollection' || !Array.isArray(geo.features)) {
      throw new Error('Некорректный GeoJSON регионов ' + code + '.');
    }
    const normalized = {
      type: 'FeatureCollection',
      features: geo.features.filter(f => f && f.geometry && f.properties).map(f => ({
        ...f,
        properties: {
          ...f.properties,
          __myAtlasName: f.properties.shapeName || f.properties.shapeNameAlt ||
            f.properties.NAME_1 || f.properties.name || 'Регион',
          __myAtlasCode: f.properties.shapeISO || f.properties.shapeID || '',
          __myAtlasSource: metadata.boundarySource || 'geoBoundaries',
          __myAtlasLicense: metadata.boundaryLicense || 'Check source metadata',
          __myAtlasYear: metadata.boundaryYearRepresented || metadata.boundaryYear || ''
        }
      }))
    };
    memory.set(code, normalized);
    try { localStorage.setItem(CACHE_PREFIX + code, JSON.stringify(normalized)); } catch (_) { /* quota/private mode */ }
    return normalized;
  }

  function findRegion(collection, query) {
    if (!collection || !Array.isArray(collection.features)) return null;
    const wanted = norm(query);
    if (!wanted) return null;
    const exact = collection.features.find(f => norm(f.properties.__myAtlasName) === wanted);
    if (exact) return exact;
    const matches = collection.features.filter(f => {
      const name = norm(f.properties.__myAtlasName);
      return name.startsWith(wanted) || wanted.startsWith(name);
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function pointOnSegment(point, start, end) {
    const [x, y] = point, [x1, y1] = start, [x2, y2] = end;
    const cross = (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1);
    if (Math.abs(cross) > 1e-10) return false;
    return x >= Math.min(x1, x2) - 1e-10 && x <= Math.max(x1, x2) + 1e-10 &&
      y >= Math.min(y1, y2) - 1e-10 && y <= Math.max(y1, y2) + 1e-10;
  }

  function ringContains(point, ring) {
    if (!Array.isArray(ring) || ring.length < 4) return false;
    const [x, y] = point;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i];
      if (!Array.isArray(a) || !Array.isArray(b)) continue;
      if (pointOnSegment(point, a, b)) return true;
      const crosses = ((b[1] > y) !== (a[1] > y)) &&
        (x < (a[0] - b[0]) * (y - b[1]) / (a[1] - b[1]) + b[0]);
      if (crosses) inside = !inside;
    }
    return inside;
  }

  function polygonContains(point, rings) {
    if (!Array.isArray(rings) || !rings.length || !ringContains(point, rings[0])) return false;
    for (let i = 1; i < rings.length; i++) {
      if (ringContains(point, rings[i])) return false;
    }
    return true;
  }

  function featureContainsPoint(feature, longitude, latitude) {
    const geometry = feature && feature.geometry;
    if (!geometry || !Array.isArray(geometry.coordinates)) return false;
    const point = [Number(longitude), Number(latitude)];
    if (!point.every(Number.isFinite)) return false;
    if (geometry.type === 'Polygon') return polygonContains(point, geometry.coordinates);
    if (geometry.type === 'MultiPolygon') return geometry.coordinates.some(polygon => polygonContains(point, polygon));
    return false;
  }

  function findRegionsAt(collection, longitude, latitude) {
    if (!collection || !Array.isArray(collection.features)) return [];
    return collection.features.filter(feature => featureContainsPoint(feature, longitude, latitude));
  }

  function getRegionName(feature) {
    return feature && feature.properties ? feature.properties.__myAtlasName || 'Регион' : 'Регион';
  }

  window.MyAtlasGeo = Object.freeze({ loadADM1, findRegion, findRegionsAt, getRegionName, getCountryISO3, getCountryISO2, norm });
})();