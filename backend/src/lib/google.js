// Google Maps Platform, server side. The key stays on the server.
//
//   GOOGLE_MAPS_API_KEY    server key with "Places API (New)" and "Routes API" switched on.
//                          Used to find police stations, keep them up to date, and work out
//                          driving distance and time.
//   GOOGLE_MAPS_EMBED_KEY  browser key with only "Maps Embed API" switched on (free). Sent to the
//                          apps so they can show the route on a Google map.
//
// Without GOOGLE_MAPS_API_KEY the app still routes alerts by straight-line distance, and still
// offers "Open in Google Maps"; it just can't search Google for stations or give driving times.
//
// What Google receives: the area being searched for stations, and for routes the start and end
// points (a station or an officer, and the survivor's location). No names or case details.
const KEY = () => process.env.GOOGLE_MAPS_API_KEY;
const TIMEOUT_MS = Number(process.env.GOOGLE_TIMEOUT_MS) || 8000;

export const mapsConfigured = () => !!KEY();
export const embedKey = () => process.env.GOOGLE_MAPS_EMBED_KEY || null;

async function post(url, body, fieldMask) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY(), "X-Goog-FieldMask": fieldMask },
      body: JSON.stringify(body), signal: ctrl.signal,
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    if (!res.ok) throw new Error(`Google ${res.status}: ${(json?.error?.message || text).slice(0, 200)}`);
    return json || {};
  } finally { clearTimeout(t); }
}

async function get(url, fieldMask) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { "X-Goog-Api-Key": KEY(), "X-Goog-FieldMask": fieldMask }, signal: ctrl.signal });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    if (!res.ok) throw new Error(`Google ${res.status}: ${(json?.error?.message || text).slice(0, 200)}`);
    return json || {};
  } finally { clearTimeout(t); }
}

// Only the fields we use. The phone number moves a request to Google's dearer "Enterprise" rate,
// so searches leave it out; it is fetched once per station when the station is added or refreshed.
const SEARCH_FIELDS = ["id", "displayName", "location", "formattedAddress", "businessStatus"];
const PLACE_FIELDS = [...SEARCH_FIELDS, "nationalPhoneNumber"];
const toStation = (p) => ({
  google_place_id: p.id,
  name: p.displayName?.text || "Police station",
  lat: p.location?.latitude,
  lng: p.location?.longitude,
  address: p.formattedAddress || null,
  phone: p.nationalPhoneNumber || null,
  closed: p.businessStatus === "CLOSED_PERMANENTLY",
});

// Police stations Google Maps knows within radiusKm of a point (at most 20).
export async function searchPoliceNearby(lat, lng, radiusKm) {
  const data = await post("https://places.googleapis.com/v1/places:searchNearby", {
    includedTypes: ["police"],
    maxResultCount: 20,
    rankPreference: "DISTANCE",
    locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: Math.min(radiusKm, 50) * 1000 } },
  }, SEARCH_FIELDS.map((f) => `places.${f}`).join(","));
  return (data.places || []).map(toStation).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng));
}

// Zambia, as a box (south-west and north-east corners), to steer name searches to Zambian places.
const ZAMBIA = { low: { latitude: -18.08, longitude: 21.99 }, high: { latitude: -8.2, longitude: 33.71 } };

// Places on Google Maps matching what the super admin typed, such as "Kabwata police". Police
// stations only, unless none match: then any place, each marked with whether Google lists it as
// police, so a station Google has filed under another type can still be found.
export async function searchPlacesByName(query) {
  const fields = [...SEARCH_FIELDS, "types"].map((f) => `places.${f}`).join(",");
  const ask = (strict) => post("https://places.googleapis.com/v1/places:searchText", {
    textQuery: query, includedType: "police", strictTypeFiltering: strict,
    regionCode: "ZM", locationBias: { rectangle: ZAMBIA }, pageSize: 10,
  }, fields);
  let data = await ask(true);
  if (!data.places?.length) data = await ask(false);
  return (data.places || [])
    .map((p) => ({ ...toStation(p), police: (p.types || []).includes("police") }))
    .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng));
}

// One place, fresh from Google (used to add a station and to keep it up to date).
export async function placeDetails(placeId) {
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(String(placeId))) throw new Error("Not a Google place id");
  const p = await get(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, PLACE_FIELDS.join(","));
  return toStation(p);
}

const seconds = (d) => (typeof d === "string" && /^\d+(\.\d+)?s$/.test(d) ? Math.round(parseFloat(d)) : null);

// Driving distance (metres) and time (seconds) from one point to another, with current traffic.
export async function drivingRoute(from, to) {
  const data = await post("https://routes.googleapis.com/directions/v2:computeRoutes", {
    origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
    destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
    travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE",
  }, "routes.distanceMeters,routes.duration");
  const r = data.routes?.[0];
  return r ? { distance_m: r.distanceMeters ?? null, duration_s: seconds(r.duration) } : null;
}

// Driving distance and time from one point to several (for a survivor's nearest stations).
export async function drivingToEach(from, destinations) {
  if (!destinations.length) return [];
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY(), "X-Goog-FieldMask": "originIndex,destinationIndex,distanceMeters,duration,condition" },
      body: JSON.stringify({
        origins: [{ waypoint: { location: { latLng: { latitude: from.lat, longitude: from.lng } } } }],
        destinations: destinations.map((d) => ({ waypoint: { location: { latLng: { latitude: d.lat, longitude: d.lng } } } })),
        travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE",
      }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Google ${res.status}: ${text.slice(0, 200)}`);
    // The answer is a JSON array (or newline-separated objects); either way, read every element.
    let rows; try { rows = JSON.parse(text); } catch { rows = text.split("\n").filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l.replace(/,\s*$/, ""))); }
    const out = destinations.map(() => null);
    for (const r of Array.isArray(rows) ? rows : []) {
      if (r.condition && r.condition !== "ROUTE_EXISTS") continue;
      if (Number.isInteger(r.destinationIndex) && r.destinationIndex < out.length) out[r.destinationIndex] = { distance_m: r.distanceMeters ?? null, duration_s: seconds(r.duration) };
    }
    return out;
  } finally { clearTimeout(t); }
}
