# Global geography foundation

## What changed in this branch

- Added `geo-data.js`: a shared administrative geography service for first-level subdivisions (ADM1).
- Uses the open geoBoundaries gbOpen dataset. It requests a country's ADM1 metadata and then its GeoJSON only when that country is opened.
- Uses the source's simplified GeoJSON geometry to keep browser rendering and download sizes manageable; keeps downloaded country geometry in browser localStorage, with an in-memory cache for the current session.
- Retains each boundary's source, represented year, and licence metadata in the loaded feature properties.
- Integrates the ADM1 polygons into the Leaflet map. Clicking a region opens a prefilled region visit record; saved region records are highlighted independently of the country.
- Leaves the existing `my-atlas-data-v02` storage key and the user's visit-record format intact.

## Data and coverage policy

The module is country-agnostic: it does not contain hand-written country cases. Availability and quality depend on the source's current ADM1 coverage. A country may have no open ADM1 dataset, may have incomplete boundaries, or may use a different naming convention. Such a country reports a clear loading message rather than silently coloring the whole country as a visited region.

This is a first working layer, not yet a claim that every territory and every subnational level is covered. ADM2/ADM3, city gazetteer search, multilingual aliases, disputed territories, and a repeatable global coverage audit remain subsequent work.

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

These figures measure metadata availability only, not geometric correctness, freshness, naming quality, or whether a country's administrative hierarchy matches the labels expected by users. Twenty basemap features without an unambiguous ISO-3 code need a separate territory/code reconciliation pass. The complete JSON/CSV output is retained as a GitHub Actions artifact for 30 days.
