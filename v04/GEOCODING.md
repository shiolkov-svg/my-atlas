# Geocoding adapter

`geo-search.js` provides explicit, one-shot city lookup through a replaceable provider adapter.

## Current behavior

- No requests while typing and no autocomplete.
- A search runs only when the user explicitly submits a city name.
- Optional ISO 3166-1 alpha-2 country filter.
- Returns city, administrative region, country, localized/alternative names and coordinates where available.
- Successful responses are cached in memory and local storage.
- Requests to the public Nominatim endpoint are spaced by at least 1.1 seconds in this browser session.
- The provider can be replaced by changing the endpoint or injecting another provider implementation; the rest of MY ATLAS does not depend on Nominatim.

## Important deployment constraint

The public Nominatim server is a limited community service. Its policy requires at most one request per second across the whole application, a valid identifying Referer/User-Agent, attribution, caching, and forbids client-side autocomplete. Browser requests normally send the site's Referer; the module does not attempt to spoof a User-Agent.

The local rate limiter is not a global cross-device or multi-user limiter. Therefore this public endpoint is suitable only for low-volume personal testing, not as the backend for a public MY ATLAS service. Before public launch, switch to a provider whose terms support the expected traffic, or operate a controlled proxy/service with shared rate limiting and caching. Keep the provider configurable.

Policy: https://operations.osmfoundation.org/policies/nominatim/

## Example

```js
import { createNominatimProvider } from "./geo-search.js";

const geocoder = createNominatimProvider();
const results = await geocoder.searchCity({
  query: "Tartu",
  countryCode: "EE"
});
// Present results to the user. Do not silently save a result.
// Save coordinates and region only after the user confirms the selected result.
```

This module is not yet wired into the live v0.3 interface.
