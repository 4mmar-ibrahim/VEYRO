# Nearby services data

The Egypt places index at `src/lib/maps/data/egypt-nearby.json` is derived from OpenStreetMap data by its contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright). The source is the [Geofabrik Egypt extract dated 2026-12-11](https://download.geofabrik.de/africa/egypt/egypt-261211.osm.pbf). The derived places index is distributed under the same license. Names, addresses and contact information come from mapped tags where available.

Refresh the index using a newer Geofabrik Egypt PBF and `scripts/build-egypt-nearby-index.py`. The index covers Egypt. Searches outside the region use Overpass. Driving distance and duration are provided by the configured OSRM routing service, with unavailable values left empty.

Production can override the place, routing, and geocoding endpoints with `OSM_OVERPASS_URL`, `OSM_ROUTER_URL` (the base before `/table/v1/driving`), and `OSM_GEOCODER_URL` (the search endpoint). `NEXT_PUBLIC_OSM_TILE_URL` overrides the map tile URL template. The default geocoder is queried only on manual form submission and caches identical lookups. Review the public services' usage policies and configure suitable endpoints before raising traffic.
