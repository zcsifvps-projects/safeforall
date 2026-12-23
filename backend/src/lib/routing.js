// Sends a new emergency to the nearest police station first (see lib/stations.js for the rules).
//
// The nearest station with an on-duty officer gets the alert at level 0 and is accountable for it:
// only its officers are tracked, and after the claim deadline the case escalates (department,
// then administrators, then super admins). At the same moment the department and the super
// admins get a backup notice, so a survivor never waits on one station alone. The backup notice
// is not tracked, so it never counts as a missed alert. Without a usable location, stations nearby or an on-duty
// officer at any of them, the department is alerted straight away, as before.
import { prisma, asSystem } from "../db.js";
import { alertStaff } from "./dispatch.js";
import { nearestStations, firstStation, pointOk } from "./stations.js";
import { mapsConfigured, placeDetails } from "./google.js";

export async function chooseStation(lat, lng) {
  if (!pointOk(lat, lng)) return null;
  return asSystem(async () => {
    const stations = await prisma.policeStation.findMany({ where: { is_active: true } });
    const nearest = nearestStations(stations, lat, lng);
    if (!nearest.length) return null;
    const staff = await prisma.user.findMany({
      where: { station_id: { in: nearest.map((s) => s.id) }, role: { in: ["admin", "responder"] }, deleted_at: null, suspended: false },
      select: { id: true, role: true, station_id: true, is_available: true, suspended: true, deleted_at: true },
    });
    const byStation = {};
    for (const u of staff) (byStation[u.station_id] ||= []).push(u);
    return firstStation(nearest, byStation);
  });
}

// Alerts the right people about a new emergency case. Returns what alertStaff returns, plus the
// station it went to (or null when the department was alerted).
export async function routeEmergency(c, { title, body }) {
  let pick = null;
  try { pick = await chooseStation(c.location_lat, c.location_lng); }
  catch (e) { console.error(`[routing] nearest station not worked out: ${e.message}`); }

  if (!pick) {
    const r = await alertStaff({ title, body, type: "panic_alert", relatedCaseId: c.id, departmentId: c.department_id, urgent: true, track: { case: c, level: 0 } });
    return { ...r, station: null };
  }
  const { station } = pick;
  await asSystem(async () => {
    await prisma.case.update({ where: { id: c.id }, data: { station_id: station.id, station_distance_km: station.distance_km } });
    await prisma.caseUpdate.create({
      data: {
        case_id: c.id, update_type: "note", new_value: station.name,
        note: `Sent first to ${station.name}, the nearest station with an officer on duty (${station.distance_km} km away). The department is alerted if nobody takes it in time.`,
        updated_by_name: "system", created_by: "system",
      },
    });
  }).catch((e) => console.error(`[routing] station not saved on the case: ${e.message}`));
  const r = await alertStaff({
    title, body: `${body} · nearest station: ${station.name}, ${station.distance_km} km`,
    type: "panic_alert", relatedCaseId: c.id, urgent: true, stationIds: [station.id],
    track: { case: c, level: 0 },
  });
  await backupNotice(c, station, r.ids).catch((e) => console.error(`[routing] backup notice not sent: ${e.message}`));
  return { ...r, station };
}

// The department (and super admins) hear about a station-routed emergency straight away, as
// backup. Not tracked: the station is the one held to the claim deadline.
function backupNotice(c, station, alreadyTold = []) {
  return alertStaff({
    title: "Backup: emergency sent to the nearest station",
    body: `${c.case_id || c.id} went first to ${station.name} (${station.distance_km} km). You are told as backup and it does not count against you. Claim it if the station doesn't.`,
    type: "panic_alert", relatedCaseId: c.id, departmentId: c.department_id, urgent: true, excludeIds: alreadyTold,
  });
}

// An alert sent before the phone had a GPS fix went to the department. When the first fix
// arrives, the nearest station is brought in too, if nobody has taken the case yet.
export async function routeOnFirstFix(caseId, lat, lng) {
  const c = await asSystem(() => prisma.case.findUnique({ where: { id: caseId } }));
  if (!c || c.station_id || c.assigned_responder || c.escalation_level > 0 || c.report_source !== "panic_alert") return null;
  let pick = null;
  try { pick = await chooseStation(lat, lng); } catch (e) { console.error(`[routing] nearest station not worked out: ${e.message}`); }
  if (!pick) return null;
  const { station } = pick;
  await asSystem(async () => {
    await prisma.case.update({ where: { id: c.id }, data: { station_id: station.id, station_distance_km: station.distance_km } });
    await prisma.caseUpdate.create({
      data: {
        case_id: c.id, update_type: "note", new_value: station.name,
        note: `Location found after the alert. Sent to ${station.name}, the nearest station with an officer on duty (${station.distance_km} km away).`,
        updated_by_name: "system", created_by: "system",
      },
    });
  });
  await alertStaff({
    title: "PANIC ALERT", body: `${c.case_id} — location found · nearest station: ${station.name}, ${station.distance_km} km`,
    type: "panic_alert", relatedCaseId: c.id, urgent: true, stationIds: [station.id],
    track: { case: c, level: 0 },
  });
  return station;
}

// Google's terms allow keeping a place's details for at most 30 days, so stations found on
// Google Maps are refreshed from Google every few weeks. Runs once a day.
const REFRESH_DAYS = 25;
export async function refreshGoogleStations(limit = 100) {
  if (!mapsConfigured()) return 0;
  const due = await asSystem(() => prisma.policeStation.findMany({
    where: { source: "google", google_place_id: { not: null }, OR: [{ google_refreshed_at: null }, { google_refreshed_at: { lt: new Date(Date.now() - REFRESH_DAYS * 864e5) } }] },
    take: limit,
  }));
  let n = 0;
  for (const s of due) {
    try {
      const g = await placeDetails(s.google_place_id);
      await asSystem(() => prisma.policeStation.update({
        where: { id: s.id },
        data: { name: g.name, lat: g.lat, lng: g.lng, address: g.address, phone: g.phone || s.phone, google_refreshed_at: new Date(), ...(g.closed ? { is_active: false } : {}) },
      }));
      n++;
    } catch (e) { console.error(`[stations] ${s.id} not refreshed: ${e.message}`); }
  }
  return n;
}

export function startStationRefreshLoop() {
  const run = () => refreshGoogleStations().catch((e) => console.error("[stations]", e.message));
  const t = setInterval(run, 24 * 60 * 60 * 1000);
  t.unref();
  setTimeout(run, 60 * 1000).unref();
}
