// Police stations: finding the nearest ones to a place, and checking stations typed into the
// console. Plain functions, unit-tested without a database (test/stations.test.js).
//
// How an emergency is routed (lib/routing.js uses these):
//   1. The active stations nearest the survivor, by straight-line distance, up to MAX_ROUTE_KM away.
//   2. The nearest one with at least one on-duty officer is alerted first.
//   3. If nobody takes it within the claim deadline, the whole department is alerted, and the
//      escalation continues as before (lib/accountability.js).
// With no location, no stations nearby, or no on-duty officer at any of them, the department is
// alerted straight away, as before.
import { distanceKm } from "./areas.js";
import { PROVINCES } from "./areas.js";

export const MAX_ROUTE_KM = 60;
export const NEAREST_COUNT = 3;

const validPoint = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
export const pointOk = validPoint;

// The nearest active stations to a point, closest first, with their distance in km (1 decimal).
export function nearestStations(stations, lat, lng, { count = NEAREST_COUNT, maxKm = MAX_ROUTE_KM } = {}) {
  if (!validPoint(lat, lng)) return [];
  return stations
    .filter((s) => s.is_active !== false && validPoint(s.lat, s.lng))
    .map((s) => ({ ...s, distance_km: Math.round(distanceKm(lat, lng, s.lat, s.lng) * 10) / 10 }))
    .filter((s) => s.distance_km <= maxKm)
    .sort((a, b) => a.distance_km - b.distance_km)
    .slice(0, count);
}

// Who to alert first: the nearest station (of the nearest few) that has an on-duty officer.
// staffByStation: { [station_id]: [users] }. Returns { station, officers } or null.
export function firstStation(nearest, staffByStation) {
  for (const s of nearest) {
    const officers = (staffByStation[s.id] || []).filter((u) => !u.suspended && !u.deleted_at && ["responder", "admin"].includes(u.role));
    if (officers.some((u) => u.is_available !== false)) return { station: s, officers };
  }
  return null;
}

// Centres of the searches that together cover a circle, for finding stations on Google Maps.
// Google returns at most 20 places per search, so a city is searched in smaller circles of
// tileKm radius. The tiles are spaced so their circles overlap and leave no gaps.
export function searchTiles(lat, lng, radiusKm, tileKm = 4, maxTiles = 40) {
  if (radiusKm <= tileKm) return [{ lat, lng, radius_km: radiusKm }];
  const step = tileKm * Math.SQRT2; // squares of side tileKm*√2 are covered by circles of radius tileKm
  const kmPerDegLat = 110.574;
  const kmPerDegLng = 111.32 * Math.cos((lat * Math.PI) / 180);
  const n = Math.ceil(radiusKm / step);
  const tiles = [];
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const dx = i * step; const dy = j * step;
      if (Math.hypot(dx, dy) > radiusKm + tileKm) continue;
      tiles.push({ lat: lat + dy / kmPerDegLat, lng: lng + dx / kmPerDegLng, radius_km: tileKm, d: Math.hypot(dx, dy) });
    }
  }
  return tiles.sort((a, b) => a.d - b.d).slice(0, maxTiles).map(({ d, ...t }) => t);
}

// A station typed in by hand. Returns { data } or { error }.
export function cleanStation(body = {}) {
  const text = (v, max) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
  const name = text(body.name, 120);
  if (!name || name.length < 3) return { error: "Give the station a name" };
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!validPoint(lat, lng)) return { error: "Give the station's location as a latitude and longitude, for example -15.416, 28.283" };
  const province = body.province ? String(body.province) : null;
  if (province && !PROVINCES.includes(province)) return { error: "Choose a province from the list" };
  const phone = text(body.phone, 30);
  if (phone && !/^[+\d][\d\s()-]{5,}$/.test(phone)) return { error: "That phone number doesn't look right" };
  return { data: { name, lat, lng, address: text(body.address, 200), phone, district: text(body.district, 80), province } };
}

// Links that open Google Maps (the app on phones) with driving directions. No key needed.
export const navigateUrl = (to, from) =>
  `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}${from ? `&origin=${from.lat},${from.lng}` : ""}&travelmode=driving`;
