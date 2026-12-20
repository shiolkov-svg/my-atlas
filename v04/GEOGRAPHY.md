# MY ATLAS — map geography data

## Country outlines
Country polygons use the pinned Natural Earth 1:110m Admin 0 GeoJSON dataset. This generalized world-scale dataset is intentionally much lighter than the previous 1:10m country geometry and is rendered with Leaflet Canvas to reduce browser work during zoom and redraw. Matching supports Natural Earth's `ADMIN`, `NAME`, `ISO_A2_EH`, and `ADM0_A3` properties.

## Regional boundaries
- Russia: bundled Natural Earth 1:50m administrative level 1 boundaries (`data/russia-admin1.geojson`). The bundled file includes 85 regional features and preserves Russian local names for matching.
- Other countries: loaded on demand from the geoBoundaries `gbOpen` API, using the simplified ADM1 GeoJSON where available. The application requests boundaries only for countries that have at least one saved region.

## Attribution and licensing
- Natural Earth data is public domain: https://www.naturalearthdata.com/about/terms-of-use/
- geoBoundaries boundary metadata includes the license and source for each country. The Russian gbOpen ADM1 dataset is ODbL 1.0 and sourced from OpenStreetMap / Wambacher. Users of other countries' boundaries must follow the license returned in that country's metadata.
- Base map tiles and geocoding are provided by OpenStreetMap contributors; see https://www.openstreetmap.org/copyright.

Regional boundary availability, naming and detail depend on the source dataset for each country. The map does not infer a region's status from a city unless the city is linked to that region in the atlas.
