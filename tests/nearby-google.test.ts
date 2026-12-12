import assert from "node:assert/strict";
import { test } from "node:test";
import { isCoordinates, searchNearbyGoogle, verifyPhotoRequest } from "../src/lib/maps/nearby-google.server";
import { directionsUrl } from "../src/lib/maps/nearby-services";

test("ranks Places candidates by routed kilometers and retains Google photo attribution", async (context) => {
  const origin = { lat: 30.045, lng: 31.24 };
  const photoName = "places/near/photos/example";
  const googlePlaces = ["far", "near", "unknown", ...Array.from({ length: 9 }, (_, index) => "point" + index)];
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, "https://places.googleapis.com/v1/places:searchNearby");
    const fields = new Headers(options.headers).get("X-Goog-FieldMask");
    assert.match(fields ?? "", /routingSummaries/);
    assert.match(fields ?? "", /internationalPhoneNumber/);
    assert.equal(new Headers(options.headers).get("X-Goog-Api-Key"), "fixture-key");
    const body = JSON.parse(String(options.body));
    assert.deepEqual(body.includedTypes, ["car_repair"]);
    assert.equal(body.rankPreference, "DISTANCE");
    assert.deepEqual(body.routingParameters, { origin: { latitude: origin.lat, longitude: origin.lng }, travelMode: "DRIVE" });
    return Response.json({
      places: googlePlaces.map((id) => ({
        id, displayName: { text: id }, formattedAddress: "Fixture address",
        location: { latitude: 30.07, longitude: 31.26 },
        ...(id === "near" ? {
          internationalPhoneNumber: "+20 2 12345678",
          photos: [{ name: photoName, authorAttributions: [{ displayName: "Photo author", uri: "https://example.com/author" }] }],
        } : {}),
      })),
      routingSummaries: [
        { legs: [{ distanceMeters: 6000, duration: "600s" }] },
        { legs: [{ distanceMeters: 900, duration: "123.5s" }] },
        {},
        ...Array.from({ length: 9 }, (_, index) => ({ legs: [{ distanceMeters: 7000 + index, duration: "500s" }] })),
      ],
    });
  });
  const results = await searchNearbyGoogle("fixture-key", origin, "mechanics", "ar", new AbortController().signal);
  assert.equal(results.length, 10);
  const [nearest, farther] = results;
  assert.ok(nearest && farther);
  assert.equal(nearest.id, "near");
  assert.equal(farther.id, "far");
  assert.equal(nearest.distanceMeters, 900);
  assert.equal(nearest.durationSeconds, 123.5);
  assert.equal(nearest.phone, "+20 2 12345678");
  assert.equal(nearest.photo?.authors[0]?.name, "Photo author");
  const params = new URL(nearest.photo!.path, "https://example.com").searchParams;
  const expiry = Number(params.get("expiry"));
  const signature = params.get("signature")!;
  assert.ok(verifyPhotoRequest("fixture-key", photoName, expiry, signature));
  assert.ok(!verifyPhotoRequest("fixture-key", photoName, expiry - 200, signature));
  assert.equal(new URL(directionsUrl(nearest, origin)).searchParams.get("destination_place_id"), "near");
});

test("uses supported station and rest-stop types and exposes missing route data as null", async (context) => {
  const types: string[][] = [];
  context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    types.push(body.includedTypes);
    assert.doesNotMatch(new Headers(options.headers).get("X-Goog-FieldMask") ?? "", /PhoneNumber/);
    return Response.json({
      places: [{ id: "location", displayName: { text: "Place" }, location: { latitude: 30, longitude: 31 } }],
      routingSummaries: [{}],
    });
  });
  for (const category of ["gas_stations", "rest_stops"] as const) {
    const [place] = await searchNearbyGoogle("fixture", { lat: 30, lng: 31 }, category, "en", new AbortController().signal);
    assert.equal(place?.distanceMeters, null);
    assert.equal(place?.durationSeconds, null);
    assert.equal(place?.photo, undefined);
    assert.equal(place?.phone, undefined);
  }
  assert.deepEqual(types, [["gas_station"], ["rest_stop", "truck_stop"]]);
  assert.equal(isCoordinates({ lat: 91, lng: 0 }), false);
  assert.equal(isCoordinates({ lat: 0, lng: 0 }), true);
});
