// Police stations: nearest station, who goes first, Google search tiles, checks, and what is sent
// to Google (lib/stations.js, lib/google.js). No database or Google account needed.
//
//   npm run test:stations
import test from "node:test";
import assert from "node:assert/strict";

const { nearestStations, firstStation, searchTiles, cleanStation, navigateUrl } = await import("../src/lib/stations.js");
const { distanceKm } = await import("../src/lib/areas.js");
const google = await import("../src/lib/google.js");

// Lusaka, roughly. Mtendere is east of the centre, Matero north-west.
const SURVIVOR = { lat: -15.402, lng: 28.355 };
const stations = [
  { id: "s-central", name: "Central Police", lat: -15.416, lng: 28.283, is_active: true },
  { id: "s-mtendere", name: "Mtendere Police", lat: -15.405, lng: 28.360, is_active: true },
  { id: "s-kalingalinga", name: "Kalingalinga Police", lat: -15.410, lng: 28.335, is_active: true },
  { id: "s-closed", name: "Old Post", lat: -15.402, lng: 28.355, is_active: false },
  { id: "s-ndola", name: "Ndola Central", lat: -12.968, lng: 28.636, is_active: true },
];

test("nearest stations: closest first, inactive and far-away ones left out", () => {
  const near = nearestStations(stations, SURVIVOR.lat, SURVIVOR.lng);
  assert.deepEqual(near.map((s) => s.id), ["s-mtendere", "s-kalingalinga", "s-central"]);
  assert.ok(near[0].distance_km < 1);
  assert.ok(!near.some((s) => s.id === "s-ndola"), "Ndola is over 60 km away");
  assert.deepEqual(nearestStations(stations, null, null), []);
  assert.deepEqual(nearestStations(stations, 0, 0), [], "0,0 is a missing location");
  assert.equal(nearestStations(stations, SURVIVOR.lat, SURVIVOR.lng, { count: 1 }).length, 1);
});

test("first station: the nearest one with an officer on duty", () => {
  const near = nearestStations(stations, SURVIVOR.lat, SURVIVOR.lng);
  const officer = (station_id, extra = {}) => ({ id: `${station_id}-${Math.random()}`, role: "responder", station_id, is_available: true, ...extra });
  // Mtendere's only officer is off duty; Kalingalinga has one on duty.
  let pick = firstStation(near, { "s-mtendere": [officer("s-mtendere", { is_available: false })], "s-kalingalinga": [officer("s-kalingalinga")] });
  assert.equal(pick.station.id, "s-kalingalinga");
  // Everyone at the station is alerted, including the off-duty officer (as backup).
  pick = firstStation(near, { "s-mtendere": [officer("s-mtendere"), officer("s-mtendere", { is_available: false })] });
  assert.equal(pick.station.id, "s-mtendere");
  assert.equal(pick.officers.length, 2);
  // Suspended officers and super admins don't count.
  assert.equal(firstStation(near, { "s-mtendere": [officer("s-mtendere", { suspended: true })], "s-central": [officer("s-central", { role: "super_admin" })] }), null);
  assert.equal(firstStation([], {}), null);
});

test("search tiles cover the whole circle, nearest first", () => {
  const center = { lat: -15.41, lng: 28.30 };
  const radius = 15;
  const tiles = searchTiles(center.lat, center.lng, radius, 4);
  assert.ok(tiles.length > 1 && tiles.length <= 40);
  assert.ok(distanceKm(center.lat, center.lng, tiles[0].lat, tiles[0].lng) < 0.01, "the first search is at the centre");
  // Every point of the circle is inside at least one search.
  for (let a = 0; a < 360; a += 15) {
    for (const r of [0, 5, 10, 14.9]) {
      const lat = center.lat + (r / 110.574) * Math.sin((a * Math.PI) / 180);
      const lng = center.lng + (r / (111.32 * Math.cos((center.lat * Math.PI) / 180))) * Math.cos((a * Math.PI) / 180);
      assert.ok(tiles.some((t) => distanceKm(lat, lng, t.lat, t.lng) <= t.radius_km + 0.05), `point ${a}°, ${r} km not covered`);
    }
  }
  assert.equal(searchTiles(center.lat, center.lng, 3, 4).length, 1, "a small area is one search");
});

test("stations typed in by hand", () => {
  assert.ok(cleanStation({ name: "Chelstone Police", lat: "-15.37", lng: "28.37", phone: "+260 211 123456" }).data);
  assert.ok(cleanStation({ name: "X", lat: -15, lng: 28 }).error);
  assert.ok(cleanStation({ name: "Chelstone Police", lat: 0, lng: 0 }).error);
  assert.ok(cleanStation({ name: "Chelstone Police", lat: -15, lng: 28, phone: "call me" }).error);
  assert.ok(cleanStation({ name: "Chelstone Police", lat: -15, lng: 28, province: "Nowhere" }).error);
});

test("navigate link opens Google Maps directions", () => {
  assert.equal(navigateUrl({ lat: -15.4, lng: 28.35 }), "https://www.google.com/maps/dir/?api=1&destination=-15.4,28.35&travelmode=driving");
  assert.ok(navigateUrl({ lat: -15.4, lng: 28.35 }, { lat: -15.41, lng: 28.28 }).includes("&origin=-15.41,28.28"));
});

test("Google: what is sent and how the answers are read", async (t) => {
  const real = globalThis.fetch;
  const seen = [];
  let reply = {};
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ url: String(url), headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
    return new Response(typeof reply === "string" ? reply : JSON.stringify(reply), { status: 200 });
  };
  t.after(() => { globalThis.fetch = real; delete process.env.GOOGLE_MAPS_API_KEY; });
  process.env.GOOGLE_MAPS_API_KEY = "server-key";
  assert.equal(google.mapsConfigured(), true);

  reply = { places: [
    { id: "ChIJabc123456", displayName: { text: "Mtendere Police Post" }, location: { latitude: -15.405, longitude: 28.36 }, formattedAddress: "Mtendere, Lusaka" },
    { id: "ChIJclosed0001", displayName: { text: "Old Post" }, location: { latitude: -15.4, longitude: 28.3 }, businessStatus: "CLOSED_PERMANENTLY" },
    { id: "ChIJnoloc00001", displayName: { text: "No location" } },
  ] };
  const found = await google.searchPoliceNearby(-15.4, 28.35, 80);
  const call = seen.at(-1);
  assert.equal(call.url, "https://places.googleapis.com/v1/places:searchNearby");
  assert.equal(call.headers["X-Goog-Api-Key"], "server-key");
  assert.ok(!call.headers["X-Goog-FieldMask"].includes("PhoneNumber"), "searches skip the phone number (dearer rate)");
  assert.deepEqual(call.body.includedTypes, ["police"]);
  assert.equal(call.body.locationRestriction.circle.radius, 50000, "Google allows at most 50 km");
  assert.equal(found.length, 2, "places without a location are dropped");
  assert.equal(found[0].name, "Mtendere Police Post");
  assert.equal(found[1].closed, true);

  reply = { id: "ChIJabc123456", displayName: { text: "Mtendere Police Post" }, location: { latitude: -15.405, longitude: 28.36 }, nationalPhoneNumber: "0211 123456" };
  const one = await google.placeDetails("ChIJabc123456");
  assert.equal(one.phone, "0211 123456");
  assert.ok(seen.at(-1).url.endsWith("/v1/places/ChIJabc123456"));
  await assert.rejects(google.placeDetails("../../etc/passwd"), /Not a Google place id/);

  // Name search: police only first; if nothing, any place, marked with whether it is police.
  let n = 0;
  const realReply = reply;
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ url: String(url), headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
    n++;
    const body = n === 1 ? { places: [] } : { places: [{ id: "ChIJkabwata0001", displayName: { text: "Kabwata Police" }, location: { latitude: -15.437, longitude: 28.31 }, types: ["point_of_interest"] }] };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const byName = await google.searchPlacesByName("Kabwata police");
  assert.equal(seen.at(-2).url, "https://places.googleapis.com/v1/places:searchText");
  assert.equal(seen.at(-2).body.strictTypeFiltering, true, "police stations only, first");
  assert.equal(seen.at(-1).body.strictTypeFiltering, false, "then any place");
  assert.equal(seen.at(-1).body.regionCode, "ZM");
  assert.ok(seen.at(-1).body.locationBias.rectangle, "steered to Zambia");
  assert.ok(!seen.at(-1).headers["X-Goog-FieldMask"].includes("PhoneNumber"));
  assert.equal(byName.length, 1);
  assert.equal(byName[0].police, false, "marked as not filed under police by Google");
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ url: String(url), headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
    return new Response(typeof reply === "string" ? reply : JSON.stringify(reply), { status: 200 });
  };
  reply = realReply;

  reply = { routes: [{ distanceMeters: 4200, duration: "612s" }] };
  assert.deepEqual(await google.drivingRoute({ lat: -15.41, lng: 28.28 }, { lat: -15.4, lng: 28.35 }), { distance_m: 4200, duration_s: 612 });
  assert.equal(seen.at(-1).body.travelMode, "DRIVE");

  reply = [
    { originIndex: 0, destinationIndex: 1, distanceMeters: 2500, duration: "300s", condition: "ROUTE_EXISTS" },
    { originIndex: 0, destinationIndex: 0, distanceMeters: 800, duration: "120s", condition: "ROUTE_EXISTS" },
    { originIndex: 0, destinationIndex: 2, condition: "ROUTE_NOT_FOUND" },
  ];
  const each = await google.drivingToEach({ lat: -15.4, lng: 28.35 }, [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { lat: 3, lng: 3 }]);
  assert.deepEqual(each, [{ distance_m: 800, duration_s: 120 }, { distance_m: 2500, duration_s: 300 }, null], "answers come in any order");
});
