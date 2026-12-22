const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");

(async () => {
  const { emptyAtlas, createEntity } = await import("./data-model.js");
  const atlas = emptyAtlas();
  const countries = [
    { id: "country-us", code: "US", name: "United States" },
    { id: "country-de", code: "DE", name: "Germany" },
    { id: "country-fr", code: "FR", name: "France" },
    { id: "country-uz", code: "UZ", name: "Uzbekistan" },
    { id: "country-au", code: "AU", name: "Australia" }
  ];
  for (const item of countries) {
    atlas.entities.push(createEntity("country", {
      id: item.id, names: { local: item.name, international: item.name },
      countryCode: item.code, status: "none"
    }));
  }
  const california = createEntity("region", {
    id: "region-ca", names: { local: "California", international: "California" },
    parentId: "country-us", countryCode: "US", status: "none"
  });
  const sanFrancisco = createEntity("city", {
    id: "city-sf", names: { local: "San Francisco", international: "San Francisco" },
    parentId: california.id, countryCode: "US", status: "visited",
    coordinates: { lat: 37.7749, lon: -122.4194 }
  });
  atlas.entities.push(california, sanFrancisco);
  const regionalCases = [
    { countryId: "country-de", countryCode: "DE", regionId: "region-by", region: "Bavaria", cityId: "city-munich", city: "Munich", lat: 48.1372, lon: 11.5756 },
    { countryId: "country-fr", countryCode: "FR", regionId: "region-idf", region: "Île-de-France", cityId: "city-paris", city: "Paris", lat: 48.8566, lon: 2.3522 },
    { countryId: "country-uz", countryCode: "UZ", regionId: "region-sam", region: "Samarqand", cityId: "city-sam", city: "Samarkand", lat: 39.6542, lon: 66.9597 },
    { countryId: "country-au", countryCode: "AU", regionId: "region-vic", region: "Victoria", cityId: "city-mel", city: "Melbourne", lat: -37.8136, lon: 144.9631 }
  ];
  for (const item of regionalCases) {
    atlas.entities.push(
      createEntity("region", {
        id: item.regionId, names: { local: item.region, international: item.region },
        parentId: item.countryId, countryCode: item.countryCode, status: "none"
      }),
      createEntity("city", {
        id: item.cityId, names: { local: item.city, international: item.city },
        parentId: item.regionId, countryCode: item.countryCode, status: "visited",
        coordinates: { lat: item.lat, lon: item.lon }
      })
    );
  }

  const server = spawn("python3", ["-m", "http.server", "8767", "--bind", "127.0.0.1"], {
    cwd: __dirname, stdio: "ignore"
  });
  await new Promise(resolve => setTimeout(resolve, 700));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    const failedRequests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("requestfailed", request => {
      if (/geoboundaries|natural-earth/i.test(request.url())) failedRequests.push({
        url: request.url(), error: request.failure()?.errorText
      });
    });
    await page.route("http://127.0.0.1:8767/index.html", async route => {
      const response = await route.fetch();
      const html = await response.text();
      const injected = html.replace(
        '<script type="module" src="./app.js"></script>',
        '<script>' +
          'const __originalGeoJSON=L.geoJSON;let __geoJSONCount=0;' +
          'L.geoJSON=function(...args){const layer=__originalGeoJSON(...args);__geoJSONCount++;if(__geoJSONCount===1)window.__countryLayer=layer;if(__geoJSONCount===2)window.__regionLayer=layer;return layer;};' +
          'const __originalMap=L.map;L.map=function(...args){const map=__originalMap(...args);window.__atlasMap=map;return map;};' +
        '</script><script type="module" src="./app.js"></script>'
      );
      await route.fulfill({ response, body: injected });
    });
    await page.goto("http://127.0.0.1:8767/index.html", { waitUntil: "domcontentloaded" });
    await page.evaluate(data => localStorage.setItem("my-atlas-data-v04", JSON.stringify(data)), atlas);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__atlasMap && window.__regionLayer, { timeout: 10000 });
    await page.waitForFunction(() => window.__regionLayer.getLayers().length >= 90, { timeout: 45000 });
    const loaded = await page.evaluate(() => {
      const counts = {};
      for (const layer of window.__regionLayer.getLayers()) {
        const id = layer.feature?.properties?._atlasCountryId;
        counts[id] = (counts[id] || 0) + 1;
      }
      return { total: window.__regionLayer.getLayers().length, counts };
    });
    console.log("REAL APP ADM1 LAYERS:", JSON.stringify(loaded));
    const mapStyleSnapshot = (countryCode, regionName) => page.evaluate(({ countryCode, regionName }) => {
      const country = window.__countryLayer.getLayers().find(layer => {
        const p = layer.feature?.properties || {};
        return [p.ISO_A2_EH,p.ISO_A2,p.iso_a2,p.SOV_A2,p.POSTAL].includes(countryCode);
      });
      const normalize = value => String(value || "").normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, " ").trim();
      const region = window.__regionLayer.getLayers().find(layer => {
        const p = layer.feature?.properties || {};
        return [p.name,p.name_local,p.name_ru,p.name_en,p.shapeName,p.shapeNameLocal,p.shapeNameAlt,p.shapeNameEN,p.NAME_1,p.NAME_2]
          .some(value => normalize(value) === normalize(regionName));
      });
      return {
        country: country && { fillColor: country.options.fillColor, color: country.options.color },
        region: region && { fillColor: region.options.fillColor, fillOpacity: region.options.fillOpacity, color: region.options.color, properties: region.feature?.properties }
      };
    }, { countryCode, regionName });

    const statusCases = [
      { countryId: "country-us", countryCode: "US", regionId: "region-ca", regionName: "California", cityId: "city-sf" },
      ...regionalCases.map(item => ({
        countryId: item.countryId, countryCode: item.countryCode,
        regionId: item.regionId, regionName: item.region, cityId: item.cityId
      }))
    ];
    for (const item of statusCases) {
      // City-only: neither parent polygon is filled.
      for (const entity of atlas.entities) if ([item.countryId,item.regionId,item.cityId].includes(entity.id)) entity.status = "none";
      atlas.entities.find(entity => entity.id === item.cityId).status = "visited";
      await page.evaluate(data => localStorage.setItem("my-atlas-data-v04", JSON.stringify(data)), atlas);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__regionLayer && window.__regionLayer.getLayers().length >= 90, { timeout: 45000 });
      let styles = await mapStyleSnapshot(item.countryCode, item.regionName);
      assert.ok(styles.country && styles.region, `Could not locate ${item.countryCode}/${item.regionName} real polygons`);
      assert.equal(styles.country.fillColor, "#e7ede8", `${item.countryCode}: city-only must not fill country`);
      assert.equal(styles.region.fillOpacity, 0, `${item.countryCode}: city-only must not fill region`);
      console.log(`PASS ${item.countryCode} CITY-ONLY:`, JSON.stringify(styles));

      // Region-only: only the selected region is filled.
      atlas.entities.find(entity => entity.id === item.cityId).status = "none";
      atlas.entities.find(entity => entity.id === item.regionId).status = "visited";
      await page.evaluate(data => localStorage.setItem("my-atlas-data-v04", JSON.stringify(data)), atlas);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__regionLayer && window.__regionLayer.getLayers().length >= 90, { timeout: 45000 });
      styles = await mapStyleSnapshot(item.countryCode, item.regionName);
      assert.equal(styles.region.fillColor, "#668a78", `${item.countryCode}: visited region polygon should be filled`);
      assert.equal(styles.country.fillColor, "#e7ede8", `${item.countryCode}: region-only must not fill country`);
      console.log(`PASS ${item.countryCode} REGION-ONLY:`, JSON.stringify(styles));

      // Country-only: the country is filled, but the region remains unvisited.
      atlas.entities.find(entity => entity.id === item.regionId).status = "none";
      atlas.entities.find(entity => entity.id === item.countryId).status = "visited";
      await page.evaluate(data => localStorage.setItem("my-atlas-data-v04", JSON.stringify(data)), atlas);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__regionLayer && window.__regionLayer.getLayers().length >= 90, { timeout: 45000 });
      styles = await mapStyleSnapshot(item.countryCode, item.regionName);
      assert.equal(styles.country.fillColor, "#668a78", `${item.countryCode}: visited country polygon should be filled`);
      assert.equal(styles.region.fillOpacity, 0, `${item.countryCode}: country-only must not mark region visited`);
      console.log(`PASS ${item.countryCode} COUNTRY-ONLY:`, JSON.stringify(styles));
    }


    for (const item of countries) {
      assert.ok(loaded.counts[item.id] > 0, `No real ADM1 polygons loaded for ${item.name}`);
    }

    const clicks = [
      { country: "United States", lat: 36.7, lon: -119.5 },
      { country: "Germany", lat: 48.9, lon: 11.4 },
      { country: "France", lat: 48.85, lon: 2.35 },
      { country: "Uzbekistan", lat: 39.65, lon: 66.96 },
      { country: "Australia", lat: -37.8136, lon: 144.9631 }
    ];
    for (const target of clicks) {
      await page.evaluate(({ lat, lon }) => window.__atlasMap.setView([lat, lon], 7, { animate: false }), target);
      await page.waitForTimeout(250);
      const point = await page.evaluate(({ lat, lon }) => {
        const p = window.__atlasMap.latLngToContainerPoint([lat, lon]);
        const r = document.querySelector("#map").getBoundingClientRect();
        return { x: r.left + p.x, y: r.top + p.y };
      }, target);
      await page.mouse.click(point.x, point.y);
      await page.locator("#detailDialog[open]").waitFor({ timeout: 5000 });
      const detail = await page.locator("#detailTitle").textContent();
      assert.ok(detail, `Click inside ${target.country} did not open a region card`);
      console.log(`REAL REGION CLICK ${target.country}: ${detail}`);
      await page.locator("#closeDetailDialog").click();
    }
    assert.deepEqual(errors, [], "Browser JavaScript errors occurred");
    console.log("PASS: real app loaded and selected ADM1 polygons for USA, Germany, France, Uzbekistan and Australia");
  } finally {
    await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exit(1); });
