# Global geography foundation

## What changed in this branch

- Added `geo-data.js`: a shared administrative geography service for ADM1, ADM2, and ADM3.
- Uses the open geoBoundaries gbOpen dataset and requests the selected country's selected level only when needed.
- Uses simplified GeoJSON for map rendering; each country/level has its own localStorage cache and in-memory cache.
- Retains boundary source, represented year, licence, and administrative level metadata.
- Integrates selected-level polygons into Leaflet; clicked regions create level-tagged visit records and are highlighted independently.
- Leaves the existing `my-atlas-data-v02` storage key intact; legacy region records without a level continue to mean ADM1.

## Data and coverage policy

The module is country-agnostic: it does not contain hand-written country cases. Availability and quality depend on the source's current ADM1 coverage. A country may have no open ADM1 dataset, may have incomplete boundaries, or may use a different naming convention. Such a country reports a clear loading message rather than silently coloring the whole country as a visited region.

This is a source-backed foundation, not a claim that every territory or every subnational level is covered. Coverage differs by country and level; the audit reports availability instead of silently treating missing data as a country-wide region.

## Manual acceptance checks

1. Open a country on the map; its ADM1 layer should load without adding any visit record.
2. Click a region; the add-record dialog should be prefilled with country and region, and type should be Region.
3. Save the record; the region should be highlighted while the country remains independently represented.
4. Close and reopen the country; the region should remain highlighted from saved visit data.
5. Reload the page; cached ADM1 geometry should be reused.
6. Try a country without source coverage; the rest of the map and existing records should remain usable.

## Privacy and cost

No account, paid key, or server is introduced. Geometry is fetched from a public dataset on demand and cached in the browser. Existing visit data remains local to the browser.

## Source spot-check (23 Dec 2026)

The live API metadata endpoint was checked for France (13 ADM1 units), Germany (16), and Uzbekistan (14). The source also reports a current global catalogue spanning 234 ISO codes and 719 boundary metadata records across levels. This is catalogue coverage, not a guarantee that every country has every level.

## Automated global coverage audit

A separate audit runner now checks every unique ISO-3 country/territory code in the same basemap used by MY ATLAS against geoBoundaries metadata for ADM1, ADM2, and ADM3. It uses bounded concurrency, retries transient failures, and records source, licence, year, boundary ID, and GeoJSON availability. It does not download polygon files during the audit.

Run locally with Node.js 20+:

```bash
node scripts/audit-geography.js artifacts
```

The output contains:
- `geography-coverage.json` — detailed machine-readable report and totals.
- `geography-coverage.csv` — country-by-country coverage matrix.

GitHub Actions can run the audit manually or monthly. The report is uploaded as a workflow artifact for 30 days. The audit is intentionally separate from normal app startup so the map never has to wait for hundreds of metadata requests.

## Basemap compatibility correction

The first full audit exposed a schema mismatch: the basemap now publishes ISO codes as `ISO3166-1-Alpha-3` and `ISO3166-1-Alpha-2`, and its default branch is `main`. The app and audit runner now use that current URL and property schema; ISO-3/ISO-2 extraction is centralized and covered by unit tests. The initial audit report with zero recognized codes was discarded as invalid; the corrected audit is running separately.

## First corrected global coverage result (23 Dec 2026)

The metadata-only audit completed against 258 basemap features:

| Metric | Result |
|---|---:|
| Unique ISO-3 countries/territories checked | 238 |
| Basemap features without a usable ISO-3 code | 20 |
| ADM1 metadata available | 197 / 238 (82.8%) |
| ADM2 metadata available | 179 / 238 (75.2%) |
| ADM3 metadata available | 79 / 238 (33.2%) |

Examples confirmed in the source catalogue:
- France: ADM1, ADM2, ADM3.
- Germany: ADM1, ADM2, ADM3.
- Uzbekistan: ADM1, ADM2; no ADM3 record.
- United States: ADM1 and ADM2; no ADM3 record.
- Australia: ADM1 and ADM2; no ADM3 record.

These figures measure metadata availability only, not geometric correctness, freshness, naming quality, or whether a country's administrative hierarchy matches the labels expected by users. The 20 features without ISO-3 are not 20 sovereign states: they are special or disputed areas (including Kosovo, Somaliland, Northern Cyprus, sovereign-base areas, and several uninhabited/disputed islands or border zones). They are listed individually in the audit JSON and need a deliberate product decision: show as selectable territories, attach to a parent country, or omit from the visit hierarchy. The complete JSON/CSV output is retained as a GitHub Actions artifact for 30 days.

## City search and coordinate matching

The country details panel now has city/locality search through the public Photon demo endpoint. Requests are country-scoped with the basemap's ISO-2 code, use a short debounce and abort stale requests. Photon returns city coordinates; the ADM1 point-in-polygon helper then determines the containing region where the source geometry allows it. Selecting a result pre-fills the city, country, region, and coordinates. Saved coordinates are rendered as map markers and remain part of the existing local JSON backup.

Photon's maintainers describe the public demo as suitable for very occasional project searches and provide no availability guarantee. Search text is sent to the Photon public service; the app does not create an account or store queries remotely. See [Photon API documentation](https://github.com/komoot/photon/blob/master/docs/api-v1.md).

Additional manual checks:
1. Search for a known city in France, Germany, or Uzbekistan; results must be restricted to the selected country.
2. Select a result; the city and country should be prefilled, with ADM1 region when a unique containing polygon is found.
3. Save and reload; the city marker should remain at the saved coordinates.
4. Change country while a search is pending; stale results must not replace the new country's results.
5. Close the country dialog while a request is pending; no stale region layer or result should reappear.

## Optional ADM1–ADM3 geometry validation

The audit runner supports `--geometry`. In this mode it downloads the simplified GeoJSON for every available ADM1, ADM2, and ADM3 dataset and checks each level independently:
- valid FeatureCollection structure;
- feature count and Polygon/MultiPolygon counts;
- missing, empty, and invalid geometries;
- missing region names;
- malformed coordinate pairs and coordinates outside longitude/latitude bounds;
- ring counts, invalid rings, and unclosed polygon rings.

Run:

```bash
node scripts/audit-geography.js artifacts --geometry
```

This is a structural sanity check, not a topological proof: self-intersections, gaps, overlaps, coastline precision, and administrative correctness still require GIS-level validation.

## ADM1 geometry validation result (23 Dec 2026)

A second full sweep downloaded and structurally checked the simplified ADM1 GeoJSON for all 197 countries/territories with an ADM1 metadata record:

| Check | Result |
|---|---:|
| ADM1 GeoJSON files checked | 197 / 197 |
| Region features | 3,236 |
| Polygon features | 2,471 |
| MultiPolygon features | 765 |
| Coordinate pairs inspected | 3,670,483 |
| Features missing geometry | 0 |
| Features missing region names | 0 |
| Coordinate pairs outside lon/lat bounds | 0 |
| Unclosed polygon rings | 0 |
| Failed geometry downloads | 0 |

This confirms strong structural consistency for the ADM1 source files in that run only. The result is historical and does not cover ADM2/ADM3. It does not prove there are no overlaps, gaps, self-intersections, or incorrect real-world boundaries; those require topology and reference-data comparison.

## ADM1–ADM3 map selection

The same on-demand loader now supports ADM1, ADM2, and ADM3 with separate local caches. The country panel exposes a level selector; the selected level is rendered as polygons, and a clicked polygon creates a visit record tagged with its administrative level. Existing records without a level are treated as ADM1. The panel displays the boundary source, licence, and represented year from the selected dataset.

Manual checks:
1. In France or Germany, switch among levels 1, 2, and 3; each level should load its own boundaries.
2. In Uzbekistan, switch to level 3; the app should show a clear unavailable-data message and remain usable.
3. Mark a unit at ADM2, switch back to ADM1, and verify the ADM2 record is not incorrectly highlighted as an ADM1 region.
4. Reopen the country; the last saved record should persist and the correct level should be highlighted when selected.


## Expanded geometry audit (ADM1–ADM3)

The audit runner now validates the GeoJSON geometry for every available administrative level. For each country/territory it records independent geometry results for ADM1, ADM2, and ADM3, including download/FeatureCollection status, feature counts, Polygon/MultiPolygon counts, missing geometry and names, coordinate bounds, and ring closure. The CSV now contains separate geometry columns for all three levels, including feature counts, coordinate errors, missing names, unclosed rings, and whether a geometry payload was downloaded and parsed. A level with no source dataset is left blank rather than treated as a failed geometry download.

The expanded sweep has been enabled in the existing manual/monthly GitHub Actions workflow. Its global result must be recorded here only after that workflow completes; the earlier 197/197 figure is an ADM1-only result and must not be presented as coverage of all levels.


## Fallback-source assessment

The primary source remains country-specific geoBoundaries gbOpen because it provides per-boundary provenance, represented year, and licence metadata. The global composites (CGAZ) are not a suitable browser fallback: the ADM1 GeoJSON alone is roughly 344 MB, and the provider explicitly notes that composite boundaries apply a particular treatment of disputed areas. They are useful for offline research and comparison, not as a file downloaded by each user.

Candidate fallbacks, in order of suitability for a future implementation:

1. **Natural Earth ADM1** — public-domain, generalized first-order boundaries. Suitable only as a visibly labelled low-detail fallback; it must never be presented as equivalent to national or geoBoundaries detail.
2. **OpenStreetMap administrative boundaries** — potentially more detailed, but administrative-level tagging and reference dates vary by country; ODbL attribution and share-alike obligations must be respected.
3. **UN OCHA COD-AB / UN SALB** — useful country-specific authoritative or operational layers, but availability, terms, and attribution differ by individual dataset. Every layer needs a licence check before inclusion.

No fallback is silently substituted yet. The loader and UI should expose the actual provider and data quality so that users can distinguish national-source geometry from generalized or community-mapped boundaries. This avoids false confidence and prevents a missing country dataset from being mistaken for a complete region map.

## Visited-region persistence hardening (27 Dec 2026)

The app rebuilds persistent ADM1 overlays from saved place records whenever data changes or the basemap finishes loading. The refresh now clears obsolete overlays before rebuilding and loads the required country datasets concurrently. Country matching normalizes stored ISO-2/ISO-3 codes, while preserving exact country-name matching for legacy records.

The browser acceptance test now explicitly asserts that saved cities shade their containing ADM1 regions and that highlights are reconstructed after a page reload. This assertion is stronger than checking that a city appears in the list or that the country changes colour.

### Expanded persistence acceptance run (2 Jan 2027)

Commit `7a863a6574e2acaeca7341c68a1a79ef9bd7721d` expands the browser scenario to eight cities across seven countries: Paris and Nice (two distinct ADM1 fixtures in France), New York, Berlin, Sydney, Orenburg, Aktobe, and London. The test checks that all eight saved coordinates fall inside the expected region fixtures, that all seven country ADM1 caches are present, that at least eight region paths are highlighted, and that the saved city count is restored after reload.

GitHub Actions run `53286774592` completed successfully on 2 Jan 2027: JavaScript syntax checks and browser acceptance tests both passed. The browser test stubs GeoBoundaries metadata and polygon responses; it validates app persistence and region matching logic, not the accuracy or completeness of live global boundaries.
