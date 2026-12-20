const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");

(async () => {
  const server = spawn("python3", ["-m", "http.server", "8765", "--bind", "127.0.0.1"], {
    cwd: __dirname, stdio: "ignore"
  });
  await new Promise(resolve => setTimeout(resolve, 1000));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.route("https://tile.openstreetmap.org/**", route => route.abort());
    page.route("https://nominatim.openstreetmap.org/search**", route =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{
          place_id: 12345, osm_type: "relation", osm_id: 12345,
          lat: "37.5", lon: "14.0", name: "Sicily",
          display_name: "Sicily, Italy",
          namedetails: { name: "Sicily", "name:en": "Sicily", "name:it": "Sicilia" },
          address: { state: "Sicily", country: "Italy", country_code: "it" },
          type: "administrative", class: "boundary", importance: 0.8
        }])
      })
    );
    page.route("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/**", route =>
      route.fulfill({
        status: 200,
        contentType: "application/geo+json",
        body: JSON.stringify({
          type: "FeatureCollection",
          features: [{
            type: "Feature",
            properties: { ADMIN: "Testland", ISO_A2: "TL", ISO_A3: "TST" },
            geometry: { type: "Polygon", coordinates: [[
              [4, 19], [16, 19], [16, 31], [4, 31], [4, 19]
            ]] }
          }]
        })
      })
    );
    page.route("https://www.geoboundaries.org/api/current/gbOpen/TST/ADM1/", route =>
      route.fulfill({
        status: 200, contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ simplifiedGeometryGeoJSON: "https://test-fixtures.local/testland-adm1.geojson" })
      })
    );
    page.route("https://test-fixtures.local/testland-adm1.geojson", route =>
      route.fulfill({
        status: 200, contentType: "application/geo+json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          type: "FeatureCollection",
          features: [{
            type: "Feature",
            properties: { shapeName: "Test Region", shapeNameLocal: "Test Region", shapeGroup: "Testland" },
            geometry: { type: "Polygon", coordinates: [[
              [4, 19], [16, 19], [16, 31], [4, 31], [4, 19]
            ]] }
          }]
        })
      })
    );
    await page.goto("http://127.0.0.1:8765/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !!document.querySelector("#map canvas"));
    await page.waitForTimeout(500);
    const canvas = await page.locator("#map canvas").boundingBox();
    assert.ok(canvas, "Leaflet map canvas was not created");
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.locator("#entityDialog[open]").waitFor({ timeout: 5000 });
    assert.equal(await page.locator("#entityName").inputValue(), "Testland");
    await page.locator("#entityStatus").selectOption("visited");
    const boundaryResponse = page.waitForResponse("https://test-fixtures.local/testland-adm1.geojson");
    await page.locator("#entityForm button[type=submit]").click();
    await page.locator("#entityDialog").waitFor({ state: "hidden" });
    // ADM1 must load as soon as a country is saved, even with zero saved regions.
    await boundaryResponse;
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.locator("#detailDialog[open]").waitFor();
    assert.equal(await page.locator("#detailTitle").textContent(), "Test Region");
    await page.locator("#closeDetailDialog").click();
    await page.locator("#entityList [data-entity]").first().click();
    await page.locator("#detailDialog[open]").waitFor();
    assert.equal(await page.locator("#detailStatus").inputValue(), "visited");
    await page.locator("#detailStatus").selectOption("wishlist");
    await page.waitForFunction(() => {
      const data = JSON.parse(localStorage.getItem("my-atlas-data-v04"));
      return data?.entities?.some(item => item.names?.local === "Testland" && item.status === "wishlist");
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#entityList [data-entity]").first().click();
    await page.locator("#detailDialog[open]").waitFor();
    assert.equal(await page.locator("#detailStatus").inputValue(), "wishlist");
    // Regression: a region can be added without a city, and its country is resolved from geocoding.
    await page.locator("#closeDetailDialog").click();
    await page.locator("#addBtn").click();
    await page.locator("#entityDialog[open]").waitFor();
    await page.locator("#entityType").selectOption("region");
    await page.locator("#entityName").fill("Sicily");
    await page.locator("#geoSearchBtn").click();
    await page.locator("#geoResults .geo-result").first().waitFor();
    await page.locator("#geoResults .geo-result").first().click();
    assert.equal(await page.locator("#countryName").inputValue(), "Italy");
    assert.equal(await page.locator("#cityLabel").isHidden(), true);
    await page.locator("#entityForm button[type=submit]").click();
    await page.locator("#entityDialog").waitFor({ state: "hidden" });
    await page.waitForFunction(() => {
      const data = JSON.parse(localStorage.getItem("my-atlas-data-v04"));
      const region = data?.entities?.find(item => item.type === "region" && item.names?.local === "Sicily");
      const country = data?.entities?.find(item => item.id === region?.parentId);
      return region && country?.names?.local === "Italy";
    });
    // Search and filters include visit status and note text.
    await page.locator("#entitySearch").fill("Sicily");
    assert.equal(await page.locator("#entityList [data-entity]").count(), 1);
    await page.locator("#entityStatusFilter").selectOption("wishlist");
    assert.equal(await page.locator("#entityList [data-entity]").count(), 0);
    await page.locator("#entityStatusFilter").selectOption("visited");
    assert.equal(await page.locator("#entityList [data-entity]").count(), 1);
    await page.locator("#entitySearch").fill("");
    await page.locator("#entityFilter").selectOption("all");

    // Add a note and safely delete the selected region.
    await page.locator("#entityList [data-entity]").filter({hasText:"Sicily"}).click();
    await page.locator("#detailDialog[open]").waitFor();
    await page.locator("#addNoteBtn").click();
    await page.locator("#newNoteText").fill("A memorable coastline");
    await page.locator("#noteForm button[type=submit]").click();
    await page.locator(".note-card").getByText("A memorable coastline").waitFor();
    await page.locator("#closeDetailDialog").click();
    await page.locator("#entitySearch").fill("coastline");
    assert.equal(await page.locator("#entityList [data-entity]").count(), 1);
    await page.locator("#entitySearch").fill("");
    await page.locator('#entityList [data-entity]').filter({hasText:"Sicily"}).click();
    await page.locator("#detailDialog[open]").waitFor();
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#deleteEntityBtn").click();
    await page.locator("#detailDialog").waitFor({state:"hidden"});
    await page.waitForFunction(() => {
      const data = JSON.parse(localStorage.getItem("my-atlas-data-v04"));
      return !data?.entities?.some(item => item.type === "region" && item.names?.local === "Sicily");
    });

    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator(".archive-panel").isVisible(), true);
    assert.deepEqual(errors, [], "Browser JavaScript errors occurred");
    console.log("PASS: map lifecycle, persistence, region search, filters, notes, deletion and mobile layout");
  } finally {
    await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exit(1); });
