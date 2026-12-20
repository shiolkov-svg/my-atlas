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
    { id: "country-uz", code: "UZ", name: "Uzbekistan" }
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
    const mapStyleSnapshot = () => page.evaluate(() => {
      const country = window.__countryLayer.getLayers().find(layer => {
        const p = layer.feature?.properties || {};
        return [p.ISO_A2_EH,p.ISO_A2,p.iso_a2,p.SOV_A2].includes("US");
      });
      const region = window.__regionLayer.getLayers().find(layer => {
        const p = layer.feature?.properties || {};
        return [p.shapeName,p.shapeNameLocal,p.shapeNameEN,p.NAME_1,p.name].some(v => String(v || "").toLowerCase() === "california");
      });
      return {
        country: country && { fillColor: country.options.fillColor, color: country.options.color },
        region: region && { fillColor: region.options.fillColor, fillOpacity: region.options.fillOpacity, color: region.options.color }
      };
    });
    let styles = await mapStyleSnapshot();
    assert.ok(styles.country && styles.region, "Could not locate real USA and California polygons");
    assert.equal(styles.country.fillColor, "#e7ede8", "A visited city must not fill its whole country");
    assert.equal(styles.region.fillOpacity, 0, "A visited city must not fill its whole region");
    console.log("PASS CITY-ONLY MAP STYLE:", JSON.stringify(styles));

    // A visited region fills that region only, not the containing country.
    atlas.entities.find(item => item.id === "region-ca").status = "visited";
    await page.evaluate(data => localStorage.setItem("my-atlas-data-v04", JSON.stringify(data)), atlas);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__regionLayer && window.__regionLayer.getLayers().length >= 90, { timeout: 45000 });
    styles = await mapStyleSnapshot();
    assert.equal(styles.region.fillColor, "#668a78", "Visited region polygon should be filled");
    assert.equal(styles.country.fillColor, "#e7ede8", "Visited region must not fill whole country");
    console.log("PASS REGION-ONLY MAP STYLE:", JSON.stringify(styles));

    // A visited country fills the country, while an unvisited region remains unfilled.
    atlas.entities.find(item => item.id === "country-us").status = "visited";
    atlas.entities.find(item => item.id === "region-ca").status = "none";
    atlas.entities.find(item => item.id === "city-sf").status = "none";
    await page.evaluate(data => localStorage.setItem("my-atlas-data-v04", JSON.stringify(data)), atlas);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__regionLayer && window.__regionLayer.getLayers().length >= 90, { timeout: 45000 });
    styles = await mapStyleSnapshot();
    assert.equal(styles.country.fillColor, "#668a78", "Visited country polygon should be filled");
    assert.equal(styles.region.fillOpacity, 0, "Visited country must not mark every region visited");
    console.log("PASS COUNTRY-ONLY MAP STYLE:", JSON.stringify(styles));


    for (const item of countries) {
      assert.ok(loaded.counts[item.id] > 0, `No real ADM1 polygons loaded for ${item.name}`);
    }

    const clicks = [
      { country: "United States", lat: 36.7, lon: -119.5 },
      { country: "Germany", lat: 48.9, lon: 11.4 },
      { country: "France", lat: 48.85, lon: 2.35 },
      { country: "Uzbekistan", lat: 39.65, lon: 66.96 }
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
    console.log("PASS: real app loaded and selected ADM1 polygons for USA, Germany, France and Uzbekistan");
  } finally {
    await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exit(1); });
