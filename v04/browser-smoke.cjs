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
    await page.goto("http://127.0.0.1:8765/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !!document.querySelector("#map canvas"));
    await page.waitForTimeout(500);
    const canvas = await page.locator("#map canvas").boundingBox();
    assert.ok(canvas, "Leaflet map canvas was not created");
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.locator("#entityDialog[open]").waitFor({ timeout: 5000 });
    assert.equal(await page.locator("#entityName").inputValue(), "Testland");
    await page.locator("#entityStatus").selectOption("visited");
    await page.locator("#entityForm button[type=submit]").click();
    await page.locator("#entityDialog").waitFor({ state: "hidden" });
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
    assert.deepEqual(errors, [], "Browser JavaScript errors occurred");
    console.log("PASS: country click, create, status update and persistence after reload");
  } finally {
    await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exit(1); });
