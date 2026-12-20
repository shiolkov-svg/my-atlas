# MY ATLAS 0.4 — development preview

This is an isolated development version. The stable v0.3 files at the repository root and the `main` branch are intentionally unchanged.

## Current functionality

- Interactive world map with country visit states, partial-visit states and saved city markers.
- Country → region → city → place relationships with manual entry and explicit geocoding search.
- Automatic country assignment when a region is selected from search results.
- International region matching with Unicode normalization, alternate names and ISO country identifiers.
- Search across saved place names, parent geography and note text; filters by object type and visit status.
- Object cards with visit status, multiple dated notes and safe deletion of an object with its descendants.
- Russian and English interface, independent from local and international geographic names.
- Local persistence and explicit JSON backup/import.

## Data principles

- Geographic objects have stable IDs and parent links.
- Visiting one city or region does not mark the entire country as fully visited.
- A country can exist without being marked visited; wishlist is supported.
- Each object can contain multiple dated notes and visit dates.
- Deleting a parent removes its complete descendant subtree to prevent broken links.
- v0.4 uses a separate storage key (`my-atlas-data-v04`); it does not overwrite v0.3 data.

## Checks

Run `npm test` from this directory. GitHub Actions also runs a Chromium browser smoke test covering map startup, persistence, region creation, automatic country linking, search, filters, notes, deletion and a narrow mobile viewport.

## Current technical limits

- Geocoding uses the public Nominatim endpoint for low-volume personal testing. Its public service policy is not suitable as the backend for a public multi-user product; the adapter will need a production provider or a compliant self-hosted service.
- Regional boundaries are loaded on demand for countries with saved regions. Availability, naming and detail depend on upstream geoBoundaries datasets.
- Map tiles and external geographic data require an internet connection.
- Authentication, cloud sync, privacy controls, production geocoding and broad cross-country map verification remain future work before a public release.

## Data safety

Export a JSON backup before testing important records. Import explicitly replaces the current v0.4 atlas after confirmation. The v0.3 storage key is not read, modified or deleted.
