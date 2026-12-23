// Police stations and routing through the API: who may manage stations, finding stations on
// Google Maps, assigning officers, sending an emergency to the nearest station first, and routes.
// Against a real PostgreSQL database; Google is stood in for by catching its requests.
//
//   TEST_DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/beka_test npm run test:stations-api
//
// Same safety rules as auth.test.js: only TEST_DATABASE_URL is used, never the live database,
// and what is made here is deleted at the end. Skipped without TEST_DATABASE_URL.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import crypto from "node:crypto";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "stations-api-test-7d2b9e4a1c6f3e8b0a5d2c7f9e1b4a6d3c8f0e2b";
process.env.ADMIN_MFA = "off";
process.env.CORS_ORIGINS = "https://app.test";
delete process.env.AFRICALA_API_TOKEN;
delete process.env.SMTP_HOST;
delete process.env.GOOGLE_MAPS_API_KEY;
delete process.env.GOOGLE_MAPS_EMBED_KEY;

const testDb = process.env.TEST_DATABASE_URL;
const sameAsLive = !!testDb && testDb === process.env.DATABASE_URL;
if (testDb && !sameAsLive) process.env.DATABASE_URL = testDb;
const { prisma } = await import("../src/db.js");
let dbReady = !!testDb && !sameAsLive;
if (dbReady) { try { await prisma.$queryRaw`SELECT 1`; } catch { dbReady = false; } }

const { buildApp } = await import("../src/app.js");
const { hashPassword } = await import("../src/lib/passwords.js");
const { runEscalationOnce } = await import("../src/lib/escalation.js");
const { CLAIM_MINUTES } = await import("../src/lib/accountability.js");

const tag = crypto.randomBytes(4).toString("hex");
const PASSWORD = "Stations-test-pass-9";
const MOBILE = { "X-BEKA-Client": "mobile" };
// Far from any real data: a spot in the bush south of Lusaka, so other stations don't interfere.
const SPOT = { lat: -16.123, lng: 28.456 };
const near = (dLatKm, dLngKm = 0) => ({ lat: SPOT.lat + dLatKm / 110.574, lng: SPOT.lng + dLngKm / 107 });

test("police stations and routing", { skip: !dbReady && "set TEST_DATABASE_URL to a throwaway database to run these" }, async (t) => {
  const server = buildApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  // Emergencies go to the department that handles "other"; use that one, or make it.
  let dept = await prisma.department.findFirst({ where: { is_active: true, handles: { has: "other" } }, orderBy: { created_date: "asc" } });
  const madeDept = !dept;
  if (!dept) dept = await prisma.department.create({ data: { code: `ST${tag}`, name: "Stations test", handles: ["other"] } });
  const otherDept = await prisma.department.create({ data: { code: `SO${tag}`, name: `Other ${tag}`, handles: [] } });
  const madeIds = []; const stationIds = []; const caseIds = [];
  const person = async (name, data) => {
    const u = await prisma.user.create({ data: { email: `${name}-${tag}@stations.test`, full_name: `Test ${name}`, email_verified: true, password_hash: await hashPassword(PASSWORD), created_by: "test", ...data } });
    madeIds.push(u.id);
    return u;
  };
  const superAdmin = await person("super", { role: "super_admin" });
  const admin = await person("admin", { role: "admin", department_id: dept.id });
  const otherAdmin = await person("otheradmin", { role: "admin", department_id: otherDept.id });
  const nearOfficer = await person("near", { role: "responder", department_id: dept.id, is_available: true });
  const nearOffDuty = await person("nearoff", { role: "responder", department_id: dept.id, is_available: false });
  const farOfficer = await person("far", { role: "responder", department_id: dept.id, is_available: true });
  const deptOfficer = await person("dept", { role: "responder", department_id: dept.id, is_available: true });
  const survivor = await person("survivor", { role: "survivor", privacy_share_location: true });
  const survivor2 = await person("survivor2", { role: "survivor", privacy_share_location: true }); // survivors may send 6 alerts in 10 minutes

  t.after(async () => {
    server.close();
    globalThis.fetch = realFetch;
    await prisma.alertRecipient.deleteMany({ where: { case_id: { in: caseIds } } }).catch(() => {});
    await prisma.caseUpdate.deleteMany({ where: { case_id: { in: caseIds } } }).catch(() => {});
    await prisma.panicAlert.deleteMany({ where: { linked_case_id: { in: caseIds } } }).catch(() => {});
    await prisma.notification.deleteMany({ where: { related_case_id: { in: caseIds } } }).catch(() => {});
    await prisma.case.deleteMany({ where: { id: { in: caseIds } } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { OR: [{ actor_id: { in: madeIds } }, { entity_id: { in: [...madeIds, ...stationIds] } }] } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: madeIds } } });
    await prisma.policeStation.deleteMany({ where: { id: { in: stationIds } } }).catch(() => {});
    await prisma.department.deleteMany({ where: { id: { in: [otherDept.id, ...(madeDept ? [dept.id] : [])] } } }).catch(() => {});
    await prisma.$disconnect();
  });

  // Google stand-in: records requests and answers like Places and Routes would.
  const realFetch = globalThis.fetch;
  const google = { calls: [] };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!/googleapis\.com/.test(u)) return realFetch(url, init);
    google.calls.push({ url: u, body: init.body ? JSON.parse(init.body) : null });
    const ok = (o) => new Response(JSON.stringify(o), { status: 200 });
    if (u.endsWith("places:searchNearby")) {
      return ok({ places: [
        { id: `ChIJnear${tag}0001`, displayName: { text: `Near Police ${tag}` }, location: { latitude: near(1).lat, longitude: near(1).lng }, formattedAddress: "Near road" },
        { id: `ChIJfar0${tag}0002`, displayName: { text: `Far Police ${tag}` }, location: { latitude: near(9).lat, longitude: near(9).lng } },
      ] });
    }
    if (u.endsWith("places:searchText")) {
      const q = JSON.parse(init.body).textQuery.toLowerCase();
      if (!q.includes("near")) return ok({ places: [] });
      return ok({ places: [{ id: `ChIJnear${tag}0001`, displayName: { text: `Near Police ${tag}` }, location: { latitude: near(1).lat, longitude: near(1).lng }, formattedAddress: "Near road", types: ["police"] },
        { id: `ChIJsrch${tag}0003`, displayName: { text: `Near Police Post ${tag}` }, location: { latitude: near(3).lat, longitude: near(3).lng }, types: ["police"] }] });
    }
    if (u.includes("/v1/places/")) {
      const id = u.split("/v1/places/")[1];
      const isNear = id.startsWith("ChIJnear");
      const p = isNear ? near(1) : near(9);
      return ok({ id, displayName: { text: `${isNear ? "Near" : "Far"} Police ${tag}` }, location: { latitude: p.lat, longitude: p.lng }, nationalPhoneNumber: "0211 000000" });
    }
    if (u.endsWith("directions/v2:computeRoutes")) return ok({ routes: [{ distanceMeters: 1800, duration: "420s" }] });
    if (u.endsWith("v2:computeRouteMatrix")) return ok(init.body ? JSON.parse(init.body).destinations.map((_, i) => ({ originIndex: 0, destinationIndex: i, distanceMeters: 1500 * (i + 1), duration: `${300 * (i + 1)}s`, condition: "ROUTE_EXISTS" })) : []);
    return new Response("{}", { status: 404 });
  };

  const http = async (method, url, { body, headers = {} } = {}) => {
    const r = await realFetch(base + url, { method, headers: { "content-type": "application/json", ...MOBILE, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* empty */ }
    return { status: r.status, json };
  };
  const tokenOf = async (u) => (await http("POST", "/auth/login", { body: { email: u.email, password: PASSWORD } })).json.access_token;
  const tok = {};
  for (const [k, u] of Object.entries({ superAdmin, admin, otherAdmin, nearOfficer, farOfficer, deptOfficer, survivor, survivor2 })) tok[k] = await tokenOf(u);
  const fn = (name, token, body = {}) => http("POST", `/functions/${name}`, { body, headers: { authorization: `Bearer ${token}` } });

  await t.test("without a Google key, searching Google says so", async () => {
    const r = await fn("scanGoogleStations", tok.superAdmin, { center_lat: SPOT.lat, center_lng: SPOT.lng, radius_km: 10 });
    assert.equal(r.status, 503);
    process.env.GOOGLE_MAPS_API_KEY = "test-server-key";
    process.env.GOOGLE_MAPS_EMBED_KEY = "test-embed-key";
  });

  let nearStation, farStation;
  await t.test("only the super admin finds and adds stations from Google Maps", async () => {
    assert.equal((await fn("scanGoogleStations", tok.admin, { center_lat: SPOT.lat, center_lng: SPOT.lng, radius_km: 10 })).status, 403);
    assert.equal((await fn("scanGoogleStations", tok.superAdmin, { center_lat: SPOT.lat, center_lng: SPOT.lng, radius_km: 99 })).status, 400);
    const scan = await fn("scanGoogleStations", tok.superAdmin, { center_lat: SPOT.lat, center_lng: SPOT.lng, radius_km: 12 });
    assert.equal(scan.status, 200);
    assert.ok(scan.json.searches > 1, "a 12 km area takes several searches");
    assert.equal(scan.json.candidates.length, 2, "the same station found by several searches is listed once");
    assert.equal(scan.json.candidates[0].name, `Near Police ${tag}`, "nearest first");
    assert.equal(scan.json.candidates[0].added, false);

    assert.equal((await fn("addGoogleStations", tok.admin, { place_ids: [scan.json.candidates[0].google_place_id] })).status, 403);
    const add = await fn("addGoogleStations", tok.superAdmin, { place_ids: scan.json.candidates.map((c) => c.google_place_id) });
    assert.equal(add.status, 200);
    assert.equal(add.json.added.length, 2);
    stationIds.push(...add.json.added.map((s) => s.id));
    nearStation = add.json.added.find((s) => s.name.startsWith("Near"));
    farStation = add.json.added.find((s) => s.name.startsWith("Far"));
    assert.equal(nearStation.phone, "0211 000000", "the phone number comes from the details request");
    assert.equal(nearStation.source, "google");
    assert.ok(nearStation.google_refreshed_at);
    // Adding again updates instead of duplicating.
    const again = await fn("addGoogleStations", tok.superAdmin, { place_ids: [nearStation.google_place_id] });
    assert.equal(again.json.added[0].id, nearStation.id);
    const rescan = await fn("scanGoogleStations", tok.superAdmin, { center_lat: SPOT.lat, center_lng: SPOT.lng, radius_km: 12 });
    assert.ok(rescan.json.candidates.every((c) => c.added));
  });

  await t.test("searching Google Maps by name, with stations already in BEKA flagged", async () => {
    assert.equal((await fn("searchGoogleStations", tok.admin, { query: "near police" })).status, 403);
    assert.equal((await fn("searchGoogleStations", tok.superAdmin, { query: "ne" })).status, 400);
    const r = await fn("searchGoogleStations", tok.superAdmin, { query: `near police ${tag}` });
    assert.equal(r.status, 200);
    assert.equal(r.json.results.length, 2);
    const already = r.json.results.find((x) => x.google_place_id === nearStation.google_place_id);
    assert.equal(already.added, true, "the one added earlier is marked");
    assert.equal(already.station_id, nearStation.id);
    assert.equal(r.json.results.find((x) => x.google_place_id !== nearStation.google_place_id).added, false);
    assert.ok(r.json.in_beka.some((x) => x.id === nearStation.id), "similar names already in BEKA are listed");
    const none = await fn("searchGoogleStations", tok.superAdmin, { query: "nothing like this" });
    assert.deepEqual(none.json.results, []);
    // The new one can be added straight from the search.
    const add = await fn("addGoogleStations", tok.superAdmin, { place_ids: [`ChIJsrch${tag}0003`] });
    assert.equal(add.json.added.length, 1);
    stationIds.push(add.json.added[0].id);
    await fn("saveStation", tok.superAdmin, { id: add.json.added[0].id, is_active: false }); // keep it out of the routing tests
  });

  await t.test("stations added by hand, and Google's details can't be overwritten", async () => {
    assert.equal((await fn("saveStation", tok.admin, { name: "Manual Post", lat: near(30).lat, lng: near(30).lng })).status, 403);
    assert.equal((await fn("saveStation", tok.superAdmin, { name: "Manual Post", lat: 0, lng: 0 })).status, 400);
    const r = await fn("saveStation", tok.superAdmin, { name: `Manual Post ${tag}`, lat: near(30).lat, lng: near(30).lng, district: "Kafue" });
    assert.equal(r.status, 200);
    stationIds.push(r.json.station.id);
    const g = await fn("saveStation", tok.superAdmin, { id: nearStation.id, name: "Renamed", lat: 1, lng: 1, district: "Lusaka" });
    assert.equal(g.status, 200);
    assert.equal(g.json.station.name, nearStation.name, "Google's name stays");
    assert.equal(g.json.station.district, "Lusaka");
    const list = await fn("listStations", tok.deptOfficer);
    assert.ok(list.json.stations.some((s) => s.id === nearStation.id));
    assert.equal((await fn("listStations", tok.survivor)).status, 403);
  });

  await t.test("administrators assign officers to stations, within their department", async () => {
    assert.equal((await fn("setStaffStation", tok.otherAdmin, { user_id: nearOfficer.id, station_id: nearStation.id })).status, 403);
    assert.equal((await fn("setStaffStation", tok.nearOfficer, { user_id: nearOfficer.id, station_id: nearStation.id })).status, 403);
    assert.equal((await fn("setStaffStation", tok.admin, { user_id: nearOfficer.id, station_id: "nope" })).status, 400);
    for (const [u, s] of [[nearOfficer, nearStation], [nearOffDuty, nearStation], [farOfficer, farStation]]) {
      assert.equal((await fn("setStaffStation", tok.admin, { user_id: u.id, station_id: s.id })).status, 200);
    }
    assert.equal((await prisma.user.findUnique({ where: { id: nearOfficer.id } })).station_id, nearStation.id);
    // Officers can't move themselves through their profile.
    await http("PATCH", "/auth/me", { body: { station_id: farStation.id }, headers: { authorization: `Bearer ${tok.nearOfficer}` } });
    assert.equal((await prisma.user.findUnique({ where: { id: nearOfficer.id } })).station_id, nearStation.id);
  });

  let panics = 0;
  const panic = async (loc) => {
    const r = await fn("triggerEmergency", panics++ < 5 ? tok.survivor : tok.survivor2, loc ? { location_lat: loc.lat, location_lng: loc.lng } : {});
    assert.equal(r.status, 200);
    caseIds.push(r.json.case_id);
    return r.json;
  };
  const alerted = async (caseId) => (await prisma.alertRecipient.findMany({ where: { case_id: caseId } })).map((r) => r.staff_id);

  await t.test("an emergency goes first to the nearest station with an officer on duty", async () => {
    const r = await panic(near(0.5));
    assert.equal(r.station.name, nearStation.name);
    const who = await alerted(r.case_id);
    assert.ok(who.includes(nearOfficer.id));
    assert.ok(who.includes(nearOffDuty.id), "the station's off-duty officer is alerted as backup");
    assert.ok(!who.includes(farOfficer.id), "the farther station waits");
    assert.ok(!who.includes(deptOfficer.id), "the department waits");
    assert.ok(!who.includes(superAdmin.id), "super admins are not woken for the first alert");
    const c = await prisma.case.findUnique({ where: { id: r.case_id } });
    assert.equal(c.station_id, nearStation.id);
    assert.ok(c.station_distance_km > 0 && c.station_distance_km < 1);
    assert.ok(await prisma.caseUpdate.findFirst({ where: { case_id: r.case_id, new_value: nearStation.name } }), "written on the timeline");
  });

  await t.test("if the station doesn't take it in time, the whole department is alerted", async () => {
    const r = await panic(near(0.5));
    const at = new Date(Date.now() - (CLAIM_MINUTES + 1) * 60 * 1000);
    await prisma.case.update({ where: { id: r.case_id }, data: { created_date: at } });
    await prisma.alertRecipient.updateMany({ where: { case_id: r.case_id, outcome: null }, data: { alerted_at: at } });
    await runEscalationOnce();
    const c = await prisma.case.findUnique({ where: { id: r.case_id } });
    assert.equal(c.escalation_level, 1);
    const rows = await prisma.alertRecipient.findMany({ where: { case_id: r.case_id } });
    const row = (u) => rows.find((x) => x.staff_id === u.id);
    assert.equal(row(deptOfficer)?.level, 1, "the department gets it at level 1");
    assert.equal(row(nearOfficer).outcome, "missed", "the station's on-duty officer missed it");
    assert.equal(row(nearOffDuty).outcome, null, "off duty is never counted against anyone");
  });

  await t.test("if the nearest station has nobody on duty, the next one gets it", async () => {
    await prisma.user.update({ where: { id: nearOfficer.id }, data: { is_available: false } });
    const r = await panic(near(0.5));
    assert.equal(r.station.name, farStation.name);
    assert.ok((await alerted(r.case_id)).includes(farOfficer.id));
    await prisma.user.update({ where: { id: nearOfficer.id }, data: { is_available: true } });
  });

  await t.test("with no location, or no station nearby, the department is alerted as before", async () => {
    let r = await panic(null);
    assert.equal(r.station, null);
    assert.ok((await alerted(r.case_id)).includes(deptOfficer.id));
    r = await panic(near(300));
    assert.equal(r.station, null);
    assert.ok((await alerted(r.case_id)).includes(deptOfficer.id));
  });

  await t.test("the department and super admins are told at once as backup, without being held to it", async () => {
    const r = await panic(near(0.5));
    assert.equal(r.station.name, nearStation.name);
    const notes = await prisma.notification.findMany({ where: { related_case_id: r.case_id } });
    const got = (u) => notes.filter((n) => n.recipient_email === u.email);
    assert.ok(got(deptOfficer).some((n) => /backup/i.test(n.title)), "the department gets a backup notice straight away");
    assert.ok(got(superAdmin).some((n) => /backup/i.test(n.title)), "super admins get it too");
    assert.equal(got(nearOfficer).length, 1, "the station's officer gets the alert once, not a second backup copy");
    const who = await alerted(r.case_id);
    assert.ok(!who.includes(deptOfficer.id) && !who.includes(superAdmin.id), "backup is not tracked, so it can never count as missed");
    assert.ok(who.includes(nearOfficer.id), "the station is the one held to the deadline");
  });

  await t.test("an alert sent before a GPS fix goes to the nearest station when the first fix arrives", async () => {
    const sent = await fn("triggerEmergency", tok.survivor2, {});
    assert.equal(sent.status, 200);
    caseIds.push(sent.json.case_id);
    assert.equal(sent.json.station, null, "no location yet: the department is alerted");
    const spot = near(0.5);
    const fix = await fn("updateLiveLocation", tok.survivor2, { case_id: sent.json.case_id, location_lat: spot.lat, location_lng: spot.lng });
    assert.equal(fix.status, 200);
    const c = await prisma.case.findUnique({ where: { id: sent.json.case_id } });
    assert.equal(c.station_id, nearStation.id, "the case now names the nearest station");
    assert.ok((await alerted(sent.json.case_id)).includes(nearOfficer.id), "and the station is alerted and held to the deadline");
    // A later position doesn't move it again.
    const again = near(3);
    await fn("updateLiveLocation", tok.survivor2, { case_id: sent.json.case_id, location_lat: again.lat, location_lng: again.lng });
    assert.equal((await prisma.case.findUnique({ where: { id: sent.json.case_id } })).station_id, nearStation.id);
  });

  await t.test("officers get the route to the survivor; other departments don't", async () => {
    const r = await panic(near(0.5));
    let route = await fn("caseRoute", tok.nearOfficer, { case_id: r.case_id });
    assert.equal(route.status, 200);
    assert.equal(route.json.origin.label, nearStation.name, "from their station");
    assert.equal(route.json.driving_km, 1.8);
    assert.equal(route.json.driving_minutes, 7);
    assert.equal(route.json.embed_key, "test-embed-key");
    assert.ok(route.json.navigate_url.startsWith("https://www.google.com/maps/dir/?api=1&destination="));
    assert.equal(route.json.sent_to.name, nearStation.name);
    route = await fn("caseRoute", tok.nearOfficer, { case_id: r.case_id, from_lat: near(2).lat, from_lng: near(2).lng });
    assert.equal(route.json.origin.label, "Your location");
    assert.equal((await fn("caseRoute", tok.otherAdmin, { case_id: r.case_id })).status, 403);
    assert.equal((await fn("caseRoute", tok.survivor, { case_id: r.case_id })).status, 403);
  });

  await t.test("survivors see their nearest stations with driving times", async () => {
    assert.equal((await fn("nearestStations", tok.survivor, {})).status, 400);
    const r = await fn("nearestStations", tok.survivor, { lat: SPOT.lat, lng: SPOT.lng });
    assert.equal(r.status, 200);
    assert.equal(r.json.stations[0].name, nearStation.name);
    assert.equal(r.json.stations[0].driving_minutes, 5);
    assert.ok(r.json.stations[0].navigate_url);
    assert.equal(r.json.stations[0].phone, "0211 000000");
    assert.ok(!("officers" in r.json.stations[0]), "nothing about who works there");
  });

  await t.test("switching a station off stops it receiving alerts", async () => {
    await fn("saveStation", tok.superAdmin, { id: nearStation.id, is_active: false });
    const r = await panic(near(0.5));
    assert.equal(r.station.name, farStation.name);
  });
});
