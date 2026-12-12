# MY ATLAS 0.4 — development foundation

This folder contains the isolated v0.4 data layer. The production v0.3 files at the repository root are intentionally unchanged.

## Data principles

- A geographic object has a stable ID and a type: country, region, city, or place.
- Child objects refer to parents by ID, not by display-name strings.
- Local, international, and alternative names are stored separately.
- Visit status is independent from notes; wishlist is supported by the model.
- Each object can contain multiple dated notes and multiple visit dates.
- Import validates the complete structure; v3 flat records can be migrated.
- Interface language and geographic-name display policy are separate preferences.

## Current scope

The data module is implemented as a standalone ES module. It is not yet connected to the production UI. Geocoding, the new interface, service-worker cache revision, and end-to-end browser checks remain subsequent steps. Do not publish this folder as the live app until integration and testing are complete.

## Deliberate data handling

The user's current v3 test entries are not seeded into a fresh v4 atlas. Migration exists only for a deliberate future import of a backup file.
