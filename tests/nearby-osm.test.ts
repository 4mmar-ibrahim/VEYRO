import assert from "node:assert/strict";
import { test } from "node:test";
import { searchNearbyOsm } from "../src/lib/maps/nearby-osm.server";
import { directionsUrl } from "../src/lib/maps/nearby-services";

test("ranks OpenStreetMap places by driving distance and leaves missing routes unset", async (context) => {
  const origin = { lat: 40, lng: 31 };
  context.mock.method(globalThis, "fetch", async (url: URL | string) => {
    const target = new URL(url);
    if (target.searchParams.has("data")) {
      assert.match(target.searchParams.get("data")!, /car_repair/);
      return Response.json({ elements: [
        { type: "node", id: 1, lat: 40.01, lon: 31, tags: { name: "First" } },
        { type: "way", id: 2, center: { lat: 40.02, lon: 31 }, tags: { name: "Second", "contact:phone": "+201234567890" } },
        { type: "node", id: 3, lat: 40.03, lon: 31, tags: { "name:ar": "ورشة" } },
        { type: "node", id: 4, lat: 40.005, lon: 31, tags: { name: "  ", "addr:street": "Main Street" } },
      ] });
    }
    assert.match(target.pathname, /table\/v1\/driving/);
    assert.doesNotMatch(target.pathname, /40\.005/);
    return Response.json({ distances: [[0, 5000, 1200, null]], durations: [[0, 500, 120, null]] });
  });
  const results = await searchNearbyOsm(origin, "mechanics", "en", new AbortController().signal);
  assert.deepEqual(results.map((place) => place.distanceMeters), [1200, 5000, null]);
  assert.deepEqual(results.map((place) => place.durationSeconds), [120, 500, null]);
  assert.equal(results[0]?.phone, "+201234567890");
  assert.equal(results[2]?.name, "ورشة");
  assert.equal(new URL(directionsUrl(results[0]!, origin)).searchParams.get("destination_place_id"), null);
});

test("uses mapped Egyptian stations when live Overpass is unavailable", async (context) => {
  context.mock.method(globalThis, "fetch", async (url: URL | string) => {
    assert.match(new URL(url).pathname, /table\/v1\/driving/);
    return new Response(null, { status: 503 });
  });
  const results = await searchNearbyOsm({ lat: 30.0444, lng: 31.2357 }, "gas_stations", "ar", new AbortController().signal);
  assert.ok(results.length > 0 && results.length <= 10);
  assert.ok(results.every((place) => place.id.startsWith("osm:") && place.distanceMeters === null));
});
