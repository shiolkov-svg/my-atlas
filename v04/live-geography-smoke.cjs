const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");

(async () => {
  const server = spawn("python3", ["-m", "http.server", "8766", "--bind", "127.0.0.1"], {
    cwd: __dirname, stdio: "ignore"
  });
  await new Promise(resolve => setTimeout(resolve, 700));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:8766/", { waitUntil: "domcontentloaded" });
    const results = await page.evaluate(async () => {
      const output = {};
      for (const iso3 of ["USA", "DEU", "FRA", "UZB"]) {
        try {
          const metadataResponse = await fetch(`https://www.geoboundaries.org/api/current/gbOpen/${iso3}/ADM1/`);
          if (!metadataResponse.ok) throw new Error(`metadata HTTP ${metadataResponse.status}`);
          const metadata = await metadataResponse.json();
          const geometryUrl = metadata.simplifiedGeometryGeoJSON || metadata.gjDownloadURL;
          if (!geometryUrl) throw new Error("metadata has no GeoJSON URL");
          const geometryResponse = await fetch(geometryUrl);
          if (!geometryResponse.ok) throw new Error(`geometry HTTP ${geometryResponse.status}`);
          const collection = await geometryResponse.json();
          output[iso3] = {
            count: Array.isArray(collection.features) ? collection.features.length : -1,
            boundaryName: metadata.boundaryName,
            geometryUrl,
            metadataUrl: metadataResponse.url,
            geometryResponseUrl: geometryResponse.url
          };
        } catch (error) {
          output[iso3] = { error: String(error) };
        }
      }
      return output;
    });
    console.log("LIVE GEOBOUNDARIES BROWSER PROBE:", JSON.stringify(results, null, 2));
    assert.deepEqual(errors, [], "Browser JavaScript errors occurred");
    for (const [iso3, expected] of Object.entries({ USA: 56, DEU: 16, FRA: 18, UZB: 14 })) {
      assert.ok(results[iso3] && !results[iso3].error, `${iso3} browser fetch failed: ${results[iso3]?.error}`);
      assert.ok(results[iso3].count > 0, `${iso3} returned no ADM1 features`);
    }
  } finally {
    await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exit(1); });
