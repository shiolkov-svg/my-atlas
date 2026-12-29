const { test, expect } = require('@playwright/test');

const country = {type:'Feature', properties:{ADMIN:'France','ISO3166-1-Alpha-3':'FRA','ISO3166-1-Alpha-2':'FR'},geometry:{type:'Polygon',coordinates:[[[0,40],[10,40],[10,52],[0,52],[0,40]]]}};
const region = {type:'Feature',properties:{shapeName:'Île-de-France',shapeID:'fr-1'},geometry:{type:'Polygon',coordinates:[[[1,47],[4,47],[4,50],[1,50],[1,47]]]}};
const collection = features => ({type:'FeatureCollection',features});

test.beforeEach(async ({page}) => {
  await page.route('**/api/current/gbOpen/**', route => route.fulfill({json:{simplifiedGeometryGeoJSON:'https://example.test/regions',boundarySource:'Fixture'}}));
  await page.route('https://example.test/regions', route => route.fulfill({json:collection([region])}));
  await page.route('**/photon.komoot.io/**', route => route.fulfill({json:collection([{type:'Feature',properties:{name:'Paris',country:'France'},geometry:{type:'Point',coordinates:[2.35,48.86]}}])}));
  await page.route('**/datasets/geo-countries/**', route => route.fulfill({json:collection([country])}));
  await page.goto('/');
  await page.locator('#map .leaflet-interactive').first().waitFor();
});

test('country, region levels, city search, save and reload', async ({page}) => {
  const browserDiagnostics = [];
  page.on('pageerror', error => browserDiagnostics.push('pageerror: ' + error.message));
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') browserDiagnostics.push(message.type() + ': ' + message.text()); });
  await page.locator('#map .leaflet-interactive').first().dispatchEvent('click');
  await expect(page.locator('#countryDialog')).toBeVisible();
  await expect(page.locator('#countryGeoInfo')).toContainText('Fixture');
  await page.locator('[data-admin-level="2"]').click();
  await expect(page.locator('[data-admin-level="2"]')).toHaveClass(/active/);
  await page.locator('#citySearchInput').fill('Paris');
  await page.locator('[data-city-index="0"]').click();
  await expect(page.locator('#placeName')).toHaveValue('Paris');
  await expect(page.locator('#placeRegion')).toHaveValue('Île-de-France');
  await expect(page.locator('#placeAdminLevel')).toHaveValue('ADM2');
  await page.locator('#savePlaceBtn').click();
  await expect(page.locator('#countryPlacesList')).toContainText('Paris');
  // A city visit must shade its containing region, not only the country.
  await expect(page.locator('#map path.leaflet-interactive[fill="#4f8068"]').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('#visitedCitiesList')).toContainText('Paris');
  // The ADM1 highlight must survive reload and be rebuilt from saved coordinates.
  const mapState = await page.evaluate(() => ({
    hint: document.querySelector('.map-hint')?.textContent,
    paths: [...document.querySelectorAll('#map path')].map(path => ({fill:path.getAttribute('fill'), interactive:path.classList.contains('leaflet-interactive')})),
    geoCache: Object.keys(localStorage).filter(key => key.startsWith('my-atlas-geo-')),
    adm1: (() => { const g = JSON.parse(localStorage.getItem('my-atlas-geo-adm1-v2:FRA') || 'null'); return g && g.features.map(f => ({name:f.properties.__myAtlasName, level:f.properties.__myAtlasLevel, contains:window.MyAtlasGeo.featureContainsPoint(f,2.35,48.86)})); })(),
    markers: document.querySelectorAll('#map circle.leaflet-interactive').length,
    saved: JSON.parse(localStorage.getItem('my-atlas-data-v02') || '{}')
  }));
  await expect(page.locator('#map path[fill="#4f8068"]').first(), JSON.stringify({mapState,browserDiagnostics})).toBeVisible({timeout:15000});
  await expect(page.locator('#cityCount')).toHaveText('1');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('my-atlas-data-v02')));
  expect(saved.places[0].latitude).toBe(48.86);
  expect(saved.places[0].countryCode).toBe('FRA');
});

test('legacy data and manual entry', async ({page}) => {
  await page.evaluate(() => localStorage.setItem('my-atlas-data-v02', JSON.stringify({visitedCountries:[],places:[{id:'old',name:'Lyon',country:'France',type:'city'}]})));
  await page.reload();
  await expect(page.locator('#visitedCitiesList')).toContainText('Lyon');
  await page.locator('#addPlaceBtn').click();
  await page.locator('#placeName').fill('Museum');
  await page.locator('#placeCountry').fill('France');
  await page.locator('#savePlaceBtn').click();
  await expect(page.locator('#placesList')).toContainText('Museum');
  await expect(page.locator('#placesList')).toContainText('Lyon');
});
