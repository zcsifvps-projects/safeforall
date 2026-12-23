// Police stations and routes (see lib/stations.js, lib/routing.js and lib/google.js).
//
//   POST /functions/listStations        staff: every station, with how many officers each has
//   POST /functions/scanGoogleStations  { center_lat, center_lng, radius_km } | { area_id }
//                                       super admin: police stations Google Maps knows in an area
//   POST /functions/searchGoogleStations { query }  super admin: police stations on Google Maps
//                                       whose name matches, as they type, and stations already in
//                                       BEKA with a similar name
//   POST /functions/addGoogleStations   { place_ids }  super admin: add stations found on Google
//   POST /functions/saveStation         { id?, name, lat, lng, address, phone, district, province,
//                                         is_active }  super admin: add or change a station by hand
//   POST /functions/setStaffStation     { user_id, station_id | null }  administrators: the station
//                                       an officer works at (department admins: their own staff)
//   POST /functions/nearestStations     { lat, lng }  anyone signed in: the nearest stations, with
//                                       driving distance and time when Google is set up
//   POST /functions/caseRoute           { case_id, from_lat?, from_lng? }  staff: the route to a
//                                       case's location, from the officer's position or station
//   POST /functions/mapsConfig          anyone signed in: whether maps can be shown in the app
//
// Stations are protected by database rules (staff read, only the server writes), so changes go
// through these checks.
import express from "express";
import { prisma, asSystem } from "../db.js";
import { requireAuth, requireRole } from "../auth.js";
import { caseInScope, isSuper } from "../lib/rbac.js";
import { audit } from "../lib/audit.js";
import { rateLimit } from "../lib/security.js";
import { maySee } from "./activity.js";
import { nearestStations, searchTiles, cleanStation, navigateUrl, pointOk } from "../lib/stations.js";
import { mapsConfigured, embedKey, searchPoliceNearby, searchPlacesByName, placeDetails, drivingRoute, drivingToEach } from "../lib/google.js";
import { distanceKm, PROVINCES } from "../lib/areas.js";

const router = express.Router();
const STAFF = ["super_admin", "admin", "responder"];
const fail = (status, message) => Object.assign(new Error(message), { status });
const send = (res, next, e) => (e?.status ? res.status(e.status).json({ error: e.message }) : next(e));
const idOf = (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));
const googleDown = (e) => { console.error(`[google] ${e.message}`); return fail(502, "Google Maps didn't answer. Please try again in a moment."); };

router.post("/mapsConfig", requireAuth, (req, res) => {
  res.json({ google: mapsConfigured(), embed_key: embedKey() });
});

router.post("/listStations", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const { stations, staff } = await asSystem(async () => ({
      stations: await prisma.policeStation.findMany({ orderBy: [{ is_active: "desc" }, { name: "asc" }] }),
      staff: await prisma.user.findMany({ where: { station_id: { not: null }, deleted_at: null, suspended: false, role: { in: ["admin", "responder"] } }, select: { station_id: true, is_available: true } }),
    }));
    res.json({
      google: mapsConfigured(),
      stations: stations.map((s) => {
        const mine = staff.filter((u) => u.station_id === s.id);
        return { ...s, officers: mine.length, on_duty: mine.filter((u) => u.is_available !== false).length };
      }),
    });
  } catch (e) { next(e); }
});

router.post("/scanGoogleStations", requireAuth, requireRole("super_admin"), async (req, res, next) => {
  try {
    if (!mapsConfigured()) throw fail(503, "Google Maps isn't set up on this server yet (GOOGLE_MAPS_API_KEY).");
    if (!rateLimit(`stationscan:${req.user.id}`, 20, 60 * 60 * 1000).ok) throw fail(429, "That's a lot of searches this hour. Please try again later.");
    let lat = num(req.body?.center_lat); let lng = num(req.body?.center_lng); let radius = num(req.body?.radius_km);
    const areaId = idOf(req.body?.area_id);
    if (areaId) {
      const area = await asSystem(() => prisma.area.findUnique({ where: { id: areaId } }));
      if (!area) throw fail(404, "That area no longer exists");
      lat = area.center_lat; lng = area.center_lng; radius = Number.isFinite(radius) ? radius : Math.max(area.radius_km, 2);
    }
    if (!pointOk(lat, lng)) throw fail(400, "Give the centre of the search as a latitude and longitude");
    if (!Number.isFinite(radius) || radius < 0.5 || radius > 50) throw fail(400, "Search between 0.5 and 50 km around the centre");

    const tiles = searchTiles(lat, lng, radius);
    const found = new Map();
    try {
      for (const t of tiles) {
        for (const s of await searchPoliceNearby(t.lat, t.lng, t.radius_km)) {
          if (!s.closed && distanceKm(lat, lng, s.lat, s.lng) <= radius) found.set(s.google_place_id, s);
        }
      }
    } catch (e) { throw googleDown(e); }
    const known = await asSystem(() => prisma.policeStation.findMany({ where: { google_place_id: { in: [...found.keys()] } }, select: { google_place_id: true, id: true } }));
    const candidates = [...found.values()]
      .map((s) => ({ ...s, distance_km: Math.round(distanceKm(lat, lng, s.lat, s.lng) * 10) / 10, added: known.some((k) => k.google_place_id === s.google_place_id) }))
      .sort((a, b) => a.distance_km - b.distance_km);
    await audit(req, "scan_google_stations", "PoliceStation", null, { new_value: { lat, lng, radius_km: radius, searches: tiles.length, found: candidates.length } });
    res.json({ center: { lat, lng }, radius_km: radius, searches: tiles.length, candidates });
  } catch (e) { send(res, next, e); }
});

// Words that say nothing about which station it is, left out when matching names.
const FILLER = new Set(["police", "station", "post", "zambia", "lusaka", "the", "of"]);
const words = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !FILLER.has(w));

router.post("/searchGoogleStations", requireAuth, requireRole("super_admin"), async (req, res, next) => {
  try {
    const query = typeof req.body?.query === "string" ? req.body.query.trim().replace(/\s+/g, " ").slice(0, 100) : "";
    if (query.length < 3) throw fail(400, "Type at least 3 letters");
    const all = await asSystem(() => prisma.policeStation.findMany({ select: { id: true, name: true, google_place_id: true, is_active: true, address: true } }));
    // Stations already in BEKA whose name shares a word with the search, so they aren't added twice.
    const q = words(query);
    const in_beka = q.length ? all.filter((s) => words(s.name).some((w) => q.some((x) => w.startsWith(x) || x.startsWith(w)))).slice(0, 5) : [];
    if (!mapsConfigured()) return res.json({ google: false, results: [], in_beka });
    if (!rateLimit(`stationsearch:${req.user.id}`, 300, 60 * 60 * 1000).ok) throw fail(429, "That's a lot of searches this hour. Please try again later.");
    let found;
    try { found = await searchPlacesByName(query); } catch (e) { throw googleDown(e); }
    const added = new Map(all.filter((s) => s.google_place_id).map((s) => [s.google_place_id, s.id]));
    res.json({
      google: true, in_beka,
      results: found.filter((s) => !s.closed).map((s) => ({ ...s, added: added.has(s.google_place_id), station_id: added.get(s.google_place_id) || null })),
    });
  } catch (e) { send(res, next, e); }
});

router.post("/addGoogleStations", requireAuth, requireRole("super_admin"), async (req, res, next) => {
  try {
    if (!mapsConfigured()) throw fail(503, "Google Maps isn't set up on this server yet (GOOGLE_MAPS_API_KEY).");
    const ids = [...new Set((Array.isArray(req.body?.place_ids) ? req.body.place_ids : []).map(String))].slice(0, 50);
    if (!ids.length) throw fail(400, "Choose at least one station to add");
    const added = []; const skipped = [];
    for (const id of ids) {
      let g;
      try { g = await placeDetails(id); } catch (e) { console.error(`[google] ${id}: ${e.message}`); skipped.push(id); continue; }
      if (!pointOk(g.lat, g.lng)) { skipped.push(id); continue; }
      const data = { name: g.name, lat: g.lat, lng: g.lng, address: g.address, phone: g.phone, source: "google", google_refreshed_at: new Date(), is_active: !g.closed };
      const station = await asSystem(() => prisma.policeStation.upsert({
        where: { google_place_id: g.google_place_id },
        create: { ...data, google_place_id: g.google_place_id, created_by: req.user.email },
        update: data,
      }));
      added.push(station);
    }
    if (added.length) await audit(req, "add_google_stations", "PoliceStation", null, { new_value: { added: added.map((s) => ({ id: s.id, name: s.name })) } });
    res.json({ added, skipped });
  } catch (e) { send(res, next, e); }
});

router.post("/saveStation", requireAuth, requireRole("super_admin"), async (req, res, next) => {
  try {
    const id = idOf(req.body?.id);
    const isActive = req.body?.is_active === undefined ? undefined : req.body.is_active !== false;
    const out = await asSystem(async () => {
      const before = id ? await prisma.policeStation.findUnique({ where: { id } }) : null;
      if (id && !before) throw fail(404, "That station no longer exists");
      // A station from Google keeps Google's name, address and location (refreshed automatically);
      // the super admin can change its phone, district, province and whether it is in use.
      if (before?.source === "google") {
        const text = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
        const data = { phone: text(req.body?.phone, 30) ?? before.phone, district: text(req.body?.district, 80), province: req.body?.province || null, ...(isActive === undefined ? {} : { is_active: isActive }) };
        if (data.province && !PROVINCES.includes(data.province)) throw fail(400, "Choose a province from the list");
        const after = await prisma.policeStation.update({ where: { id }, data });
        await audit(req, "update_station", "PoliceStation", id, { previous_value: before, new_value: after });
        return after;
      }
      const { data, error } = cleanStation(req.body || {});
      if (error) throw fail(400, error);
      if (before) {
        const after = await prisma.policeStation.update({ where: { id }, data: { ...data, ...(isActive === undefined ? {} : { is_active: isActive }) } });
        await audit(req, "update_station", "PoliceStation", id, { previous_value: before, new_value: after });
        return after;
      }
      const made = await prisma.policeStation.create({ data: { ...data, source: "manual", is_active: isActive ?? true, created_by: req.user.email } });
      await audit(req, "create_station", "PoliceStation", made.id, { new_value: made });
      return made;
    });
    res.json({ station: out });
  } catch (e) { send(res, next, e); }
});

router.post("/setStaffStation", requireAuth, requireRole("super_admin", "admin"), async (req, res, next) => {
  try {
    const stationId = idOf(req.body?.station_id);
    const out = await asSystem(async () => {
      const target = await prisma.user.findUnique({ where: { id: String(req.body?.user_id || "") } });
      if (!maySee(req.user, target) || target.role === "super_admin") throw fail(403, "You can't change this person's station");
      if (target.id === req.user.id && !isSuper(req.user)) throw fail(403, "Ask the super admin to change your own station");
      const station = stationId ? await prisma.policeStation.findFirst({ where: { id: stationId, is_active: true } }) : null;
      if (stationId && !station) throw fail(400, "Choose a station from the list");
      await prisma.user.update({ where: { id: target.id }, data: { station_id: station?.id || null } });
      await audit(req, "set_staff_station", "User", target.id, { previous_value: { station_id: target.station_id }, new_value: { station_id: station?.id || null } });
      return { station: station ? { id: station.id, name: station.name } : null };
    });
    res.json(out);
  } catch (e) { send(res, next, e); }
});

const minutes = (s) => (s == null ? null : Math.max(1, Math.round(s / 60)));

router.post("/nearestStations", requireAuth, async (req, res, next) => {
  try {
    if (!rateLimit(`neareststations:${req.user.id}`, 30, 10 * 60 * 1000).ok) throw fail(429, "Please wait a moment and try again.");
    const lat = num(req.body?.lat); const lng = num(req.body?.lng);
    if (!pointOk(lat, lng)) throw fail(400, "Your location is needed to find the nearest police stations");
    const stations = await asSystem(() => prisma.policeStation.findMany({ where: { is_active: true }, select: { id: true, name: true, lat: true, lng: true, address: true, phone: true, is_active: true } }));
    const near = nearestStations(stations, lat, lng, { count: 3, maxKm: 100 });
    let driving = near.map(() => null);
    if (near.length && mapsConfigured()) {
      try { driving = await drivingToEach({ lat, lng }, near); } catch (e) { console.error(`[google] ${e.message}`); }
    }
    res.json({
      stations: near.map((s, i) => ({
        id: s.id, name: s.name, address: s.address, phone: s.phone, lat: s.lat, lng: s.lng,
        straight_km: s.distance_km,
        driving_km: driving[i]?.distance_m != null ? Math.round(driving[i].distance_m / 100) / 10 : null,
        driving_minutes: minutes(driving[i]?.duration_s),
        navigate_url: navigateUrl(s),
      })),
      embed_key: embedKey(),
    });
  } catch (e) { send(res, next, e); }
});

router.post("/caseRoute", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    if (!rateLimit(`caseroute:${req.user.id}`, 60, 10 * 60 * 1000).ok) throw fail(429, "Please wait a moment and try again.");
    const { c, myStation, routed } = await asSystem(async () => {
      const c = await prisma.case.findUnique({ where: { id: String(req.body?.case_id || "") }, select: { id: true, department_id: true, location_lat: true, location_lng: true, station_id: true, station_distance_km: true } });
      if (!c) throw fail(404, "Case not found");
      if (!caseInScope(req.user, c)) throw fail(403, "This case belongs to another department");
      const me = await prisma.user.findUnique({ where: { id: req.user.id }, select: { station_id: true } });
      const [myStation, routed] = await Promise.all([
        me?.station_id ? prisma.policeStation.findUnique({ where: { id: me.station_id } }) : null,
        c.station_id ? prisma.policeStation.findUnique({ where: { id: c.station_id } }) : null,
      ]);
      return { c, myStation, routed };
    });
    const to = { lat: c.location_lat, lng: c.location_lng };
    const sent_to = routed ? { name: routed.name, distance_km: c.station_distance_km } : null;
    if (!pointOk(to.lat, to.lng)) return res.json({ destination: null, sent_to, reason: "This case has no location yet." });

    // Start from where the officer is now if their device shared it, otherwise from their station.
    const here = { lat: num(req.body?.from_lat), lng: num(req.body?.from_lng) };
    const from = pointOk(here.lat, here.lng) ? { ...here, label: "Your location" }
      : myStation ? { lat: myStation.lat, lng: myStation.lng, label: myStation.name }
        : null;
    let driving = null;
    if (from && mapsConfigured()) {
      try { driving = await drivingRoute(from, to); } catch (e) { console.error(`[google] ${e.message}`); }
    }
    res.json({
      destination: to, origin: from, sent_to,
      straight_km: from ? Math.round(distanceKm(from.lat, from.lng, to.lat, to.lng) * 10) / 10 : null,
      driving_km: driving?.distance_m != null ? Math.round(driving.distance_m / 100) / 10 : null,
      driving_minutes: minutes(driving?.duration_s),
      navigate_url: navigateUrl(to, from),
      embed_key: embedKey(),
    });
  } catch (e) { send(res, next, e); }
});

export default router;
