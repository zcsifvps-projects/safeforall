// Named areas (compounds, townships) and which one a case belongs to.
//
// A case belongs to the area a staff member set on it. Otherwise, if it has a location, it belongs
// to the nearest active area whose circle (centre and radius) contains that location. Otherwise
// its area is unknown. Nothing is stored for the second rule, so correcting an area's centre or
// radius re-groups past cases at once.
const EARTH_KM = 6371;
const rad = (d) => (d * Math.PI) / 180;

export function distanceKm(lat1, lng1, lat2, lng2) {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

const validPoint = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

// The nearest active area containing the point, or null.
export function nearestArea(areas, lat, lng) {
  if (!validPoint(lat, lng)) return null;
  let best = null;
  let bestKm = Infinity;
  for (const a of areas) {
    if (a.is_active === false) continue;
    const km = distanceKm(lat, lng, a.center_lat, a.center_lng);
    if (km <= a.radius_km && km < bestKm) { best = a; bestKm = km; }
  }
  return best;
}

// { area, source } where source is "set" (a staff member chose it), "location" (worked out from
// where the case happened) or null (unknown).
export function areaOfCase(c, areas) {
  if (c.area_id) {
    const a = areas.find((x) => x.id === c.area_id);
    if (a) return { area: a, source: "set" };
  }
  const near = nearestArea(areas, c.location_lat, c.location_lng);
  return near ? { area: near, source: "location" } : { area: null, source: null };
}

// Checks and tidies an area sent by the console. Returns { data } or { error }.
export const PROVINCES = ["Lusaka", "Copperbelt", "Central", "Eastern", "Northern", "Luapula", "Western", "Southern", "North_Western", "Muchinga"];
export function cleanArea(body = {}) {
  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  if (name.length < 2) return { error: "Give the area a name" };
  const district = typeof body.district === "string" && body.district.trim() ? body.district.trim().replace(/\s+/g, " ").slice(0, 80) : null;
  const province = body.province ? String(body.province) : null;
  if (province && !PROVINCES.includes(province)) return { error: "Choose a province from the list" };
  const lat = Number(body.center_lat);
  const lng = Number(body.center_lng);
  if (!validPoint(lat, lng)) return { error: "Give the centre of the area as a latitude and longitude, for example -15.40, 28.36" };
  const radius = body.radius_km === undefined || body.radius_km === "" ? 2 : Number(body.radius_km);
  if (!Number.isFinite(radius) || radius < 0.1 || radius > 50) return { error: "The radius must be between 0.1 and 50 km" };
  return { data: { name, district, province, center_lat: lat, center_lng: lng, radius_km: Math.round(radius * 100) / 100 } };
}
