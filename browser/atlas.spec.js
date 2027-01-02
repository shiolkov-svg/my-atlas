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
  // A city visit highlights its containing region, but does not mark the country visited.
  await expect(page.locator('#map path[fill="#4f8068"]').first()).toBeVisible();
  await expect(page.locator('#map .visited-place-marker')).toBeVisible();
  await expect(page.locator('#countryCount')).toHaveText('0');
  await expect(page.locator('#map path.leaflet-interactive[fill="#e8eeea"]').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('#visitedCitiesList')).toContainText('Paris');
  await expect(page.locator('#map .visited-place-marker')).toBeVisible();
  await expect(page.locator('#countryCount')).toHaveText('0');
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


test('visited regions are restored across seven countries and continents', async ({page}) => {
  const fixtures = {
    FRA: [
      {name:'Île-de-France', ring:[[1,47],[4,47],[4,50],[1,50],[1,47]]},
      {name:'Provence-Alpes-Côte d’Azur', ring:[[6,42],[8,42],[8,44],[6,44],[6,42]]}
    ],
    USA: {name:'New York', ring:[[-75,40],[-73,40],[-73,42],[-75,42],[-75,40]]},
    DEU: {name:'Berlin', ring:[[13,52],[14,52],[14,53],[13,53],[13,52]]},
    AUS: {name:'New South Wales', ring:[[150,-35],[152,-35],[152,-32],[150,-32],[150,-35]]},
    RUS: {name:'Orenburg Oblast', ring:[[54,50],[56,50],[56,53],[54,53],[54,50]]},
    KAZ: {name:'Aktobe Region', ring:[[56,49],[58,49],[58,51],[56,51],[56,49]]},
    GBR: {name:'Greater London', ring:[[-1,50],[1,50],[1,52],[-1,52],[-1,50]]}
  };
  await page.route('**/api/current/gbOpen/**', async route => {
    const code = new URL(route.request().url()).pathname.split('/').filter(Boolean).at(-2);
    await route.fulfill({json:{simplifiedGeometryGeoJSON:'https://example.test/regions/' + code,boundarySource:'Fixture'}});
  });
  await page.route('https://example.test/regions/**', async route => {
    const code = new URL(route.request().url()).pathname.split('/').at(-1);
    const fixturesForCountry = Array.isArray(fixtures[code]) ? fixtures[code] : [fixtures[code]];
    await route.fulfill({json:collection(fixturesForCountry.map((fixture,index)=>({type:'Feature',properties:{shapeName:fixture.name,shapeID:code+'-'+(index+1)},geometry:{type:'Polygon',coordinates:[fixture.ring]}})))});
  });
  await page.evaluate(() => {
    const records = [
      {id:'fr',name:'Paris',country:'France',countryCode:'FRA',type:'city',latitude:48.86,longitude:2.35},
      {id:'nice',name:'Nice',country:'France',countryCode:'FRA',type:'city',latitude:43.70,longitude:7.26},
      {id:'us',name:'New York',country:'United States',countryCode:'USA',type:'city',latitude:40.7,longitude:-74},
      {id:'de',name:'Berlin',country:'Germany',countryCode:'DEU',type:'city',latitude:52.5,longitude:13.4},
      {id:'au',name:'Sydney',country:'Australia',countryCode:'AUS',type:'city',latitude:-33.8,longitude:151.2},
      {id:'ru',name:'Orenburg',country:'Russia',countryCode:'RUS',type:'city',latitude:51.77,longitude:55.1},
      {id:'kz',name:'Aktobe',country:'Kazakhstan',countryCode:'KAZ',type:'city',latitude:50.28,longitude:57.17},
      {id:'gb',name:'London',country:'United Kingdom',countryCode:'GBR',type:'city',latitude:51.5,longitude:-0.12}
    ];
    localStorage.setItem('my-atlas-data-v02', JSON.stringify({visitedCountries:[],places:records}));
  });
  await page.reload();
  await expect.poll(() => page.locator('#map path[fill="#4f8068"]').count(), {timeout:15000}).toBeGreaterThanOrEqual(8);
  const validation = await page.evaluate(() => {
    const points = {FRA:[[2.35,48.86],[7.26,43.70]],USA:[[-74,40.7]],DEU:[[13.4,52.5]],AUS:[[151.2,-33.8]],RUS:[[55.1,51.77]],KAZ:[[57.17,50.28]],GBR:[[-0.12,51.5]]};
    return Object.fromEntries(Object.entries(points).map(([code,coordinates]) => {
      const geo = JSON.parse(localStorage.getItem('my-atlas-geo-adm1-v2:' + code) || 'null');
      return [code, {cached:!!geo, pointsInside:!!geo && coordinates.every(([lon,lat]) => geo.features.some(feature => window.MyAtlasGeo.featureContainsPoint(feature,lon,lat))), featureCount:geo?.features.length || 0}];
    }));
  });
  expect(Object.values(validation).every(item => item.cached && item.pointsInside)).toBe(true);
  expect(validation.FRA.featureCount).toBe(2);
  await expect(page.locator('#cityCount')).toHaveText('8');
});



test('explicit ADM2 and ADM3 region visits are restored after reload', async ({page}) => {
  const levelFixtures = {
    ADM2:{name:'County North',ring:[[1,47],[4,47],[4,50],[1,50],[1,47]]},
    ADM3:{name:'Municipality Central',ring:[[1.5,48],[3,48],[3,49.5],[1.5,49.5],[1.5,48]]}
  };
  await page.route('**/api/current/gbOpen/**', async route => {
    const parts = new URL(route.request().url()).pathname.split('/').filter(Boolean);
    const level = parts.at(-1);
    await route.fulfill({json:{simplifiedGeometryGeoJSON:'https://example.test/regions/FRA-' + level,boundarySource:'Fixture'}});
  });
  await page.route('https://example.test/regions/FRA-**', async route => {
    const level = new URL(route.request().url()).pathname.split('-').at(-1);
    const fixture = levelFixtures[level];
    await route.fulfill({json:collection([{type:'Feature',properties:{shapeName:fixture.name,shapeID:'fr-'+level},geometry:{type:'Polygon',coordinates:[fixture.ring]}}])});
  });
  await page.evaluate(() => {
    localStorage.setItem('my-atlas-data-v02', JSON.stringify({
      visitedCountries:[],
      places:[
        {id:'adm2',name:'County North',country:'France',countryCode:'FRA',type:'region',adminLevel:'ADM2'},
        {id:'adm3',name:'Municipality Central',country:'France',countryCode:'FRA',type:'region',adminLevel:'ADM3'}
      ]
    }));
  });
  await page.reload();
  await expect.poll(() => page.locator('#map path[fill="#4f8068"]').count(), {timeout:15000}).toBe(2);
  const caches = await page.evaluate(() => ({
    adm2:!!localStorage.getItem('my-atlas-geo-adm2-v2:FRA'),
    adm3:!!localStorage.getItem('my-atlas-geo-adm3-v2:FRA')
  }));
  expect(caches).toEqual({adm2:true,adm3:true});
  await expect(page.locator('#regionCount')).toHaveText('2');
});

test('mobile layout keeps map and entry form usable without horizontal overflow', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('#map')).toBeVisible();
  const dimensions = await page.evaluate(() => ({viewport:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
  await page.locator('#addPlaceBtn').click();
  await expect(page.locator('#placeDialog')).toBeVisible();
  await expect(page.locator('#placeName')).toBeVisible();
  await expect(page.locator('#savePlaceBtn')).toBeVisible();
});


test('a country is marked visited only after explicit confirmation', async ({page}) => {
  await page.locator('#map .leaflet-interactive').first().click();
  await expect(page.locator('#countryDialog')).toBeVisible();
  await expect(page.locator('#countryCount')).toHaveText('0');
  await page.locator('#toggleCountryVisited').click();
  await expect(page.locator('#countryCount')).toHaveText('1');
  await expect(page.locator('#map path.leaflet-interactive[fill="#b5d0bf"]').first()).toBeVisible();
  await page.locator('#toggleCountryVisited').click();
  await expect(page.locator('#countryCount')).toHaveText('0');
  await expect(page.locator('#map path.leaflet-interactive[fill="#e8eeea"]').first()).toBeVisible();
});
