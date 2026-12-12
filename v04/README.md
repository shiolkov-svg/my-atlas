# MY ATLAS 0.4 — development foundation

This is an isolated development area. The production v0.3 files at the repository root are intentionally unchanged.

## Modules

- `data-model.js` — linked country / region / city / place entities, names, visit status, visit dates, notes, validation and v3 migration.
- `geo-search.js` — explicit city lookup through a replaceable geocoder adapter; no autocomplete.
- `i18n.js` — Russian and English interface strings, separate from geographic names.
- `storage.js` — isolated local persistence and JSON import/export using a v0.4-only storage key.
- `tests/` — automated checks for the data model and localization.

## Data principles

- Geographic objects have stable IDs and parent links.
- A country can exist without being marked visited.
- Visit status is independent from notes; wishlist is supported.
- Each object can contain multiple dated notes and multiple visit dates.
- Local, international and alternative names are stored separately.
- Interface language and geographic-name display policy are independent.
- Imports are explicit and validated. Fresh v0.4 data starts empty.

## Checks

Run `npm test` from this directory. GitHub Actions is configured to run the same checks for pushes to `develop/0.4`.

## Important limitations

The modules are not yet integrated into the production UI. Geocoding currently uses the public Nominatim endpoint for low-volume personal testing; its policy does not make it suitable as the backend for a public multi-user product. The adapter is replaceable.

No live browser preview or end-to-end UI test has been completed. Do not publish this directory as the live app until integration, accessibility, mobile layout, import/export and browser behavior are tested.

## Data safety

The v0.4 storage key is `my-atlas-data-v04`. The v0.3 key `my-atlas-data-v02` is not read, modified or deleted. The user's current v3 test records are not seeded into the fresh v4 atlas.
