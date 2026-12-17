// The analytics numbers (lib/analytics.js) and area matching (lib/areas.js). No database needed.
//
//   npm run test:analytics
import test from "node:test";
import assert from "node:assert/strict";

process.env.JWT_SECRET ||= "analytics-unit-test-secret-1f6b3c9e2a7d4f8b0c5e1a9d3b7f2c6e";
const { summarize, periodFrom } = await import("../src/lib/analytics.js");
const { nearestArea, areaOfCase, cleanArea, distanceKm } = await import("../src/lib/areas.js");

const MIN = 60 * 1000;
const H = 60 * MIN;
const from = new Date("2026-12-01T00:00:00+02:00");
const to = new Date("2026-12-08T00:00:00+02:00");
const at = (day, hour = 10, minute = 0) => new Date(`2026-12-0${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+02:00`);

const MTENDERE = { id: "a1", name: "Mtendere", district: "Lusaka", center_lat: -15.402, center_lng: 28.355, radius_km: 1.5, is_active: true };
const KALINGALINGA = { id: "a2", name: "Kalingalinga", district: "Lusaka", center_lat: -15.410, center_lng: 28.335, radius_km: 1.2, is_active: true };
const OLD = { id: "a3", name: "Old area", district: null, center_lat: -15.402, center_lng: 28.355, radius_km: 5, is_active: false };
const areas = [MTENDERE, KALINGALINGA, OLD];
const departments = [{ id: "d1", name: "Victim Support Unit" }, { id: "d2", name: "Child Protection" }];
const staff = [
  { id: "u1", email: "banda@police.zm", full_name: "Officer Banda", role: "responder", department_id: "d1" },
  { id: "u2", email: "phiri@police.zm", full_name: "Officer Phiri", role: "responder", department_id: "d1" },
  { id: "u3", email: "x1@staff.beka.invalid", login_phone: "+260971000003", full_name: null, role: "responder", department_id: "d1" },
  { id: "u9", email: "hq@police.zm", full_name: "HQ", role: "super_admin", department_id: null },
];

const base = { status: "received", report_source: "report", incident_type: "physical_violence", risk_level: "medium", department_id: "d1", area_id: null, location_lat: null, location_lng: null, assigned_responder: null, acknowledged_at: null, resolved_at: null, escalation_level: 0 };
const cases = [
  // Mtendere by location, taken after 6 minutes, resolved after 26 hours.
  { ...base, id: "c1", created_date: at(1), location_lat: -15.401, location_lng: 28.356, status: "resolved", assigned_responder: "banda@police.zm", acknowledged_at: new Date(at(1).getTime() + 6 * MIN).toISOString(), resolved_at: new Date(at(1).getTime() + 26 * H).toISOString() },
  // Emergency in Mtendere, nobody took it, escalated to level 3.
  { ...base, id: "c2", created_date: at(2), report_source: "panic_alert", incident_type: "other", location_lat: -15.403, location_lng: 28.354, escalation_level: 3 },
  // Set to Kalingalinga by staff although its location is in Mtendere; assigned after 30 minutes.
  { ...base, id: "c3", created_date: at(3), area_id: "a2", location_lat: -15.402, location_lng: 28.355, status: "assigned", assigned_responder: "phiri@police.zm" },
  // No location, not routed, waiting.
  { ...base, id: "c4", created_date: at(5), department_id: null },
  // Emergency claimed from the alert by Phiri after 4 minutes; Banda missed it, gave a reason.
  { ...base, id: "c5", created_date: at(6, 23, 30), report_source: "panic_alert", incident_type: "other", status: "acknowledged", assigned_responder: "phiri@police.zm", escalation_level: 1 },
];
const updates = [
  { case_id: "c3", new_value: "phiri@police.zm", created_date: new Date(at(3).getTime() + 30 * MIN) },
  { case_id: "c3", new_value: null, created_date: new Date(at(3).getTime() + 10 * MIN) }, // a release is not taking
];
const recipients = [
  { case_id: "c2", staff_email: "banda@police.zm", on_duty: true, alerted_at: at(2), seen_at: null, outcome: "missed", decided_at: new Date(at(2).getTime() + 5 * MIN), reason_code: null, reason_at: null },
  { case_id: "c2", staff_email: "x1@staff.beka.invalid", on_duty: false, alerted_at: at(2), outcome: null },
  { case_id: "c5", staff_email: "phiri@police.zm", on_duty: true, alerted_at: at(6, 23, 30), seen_at: at(6, 23, 31), outcome: "claimed", decided_at: new Date(at(6, 23, 30).getTime() + 4 * MIN) },
  { case_id: "c5", staff_email: "banda@police.zm", on_duty: true, alerted_at: at(6, 23, 30), outcome: "missed", decided_at: at(6, 23, 35), reason_code: "no_transport", reason_at: at(7) },
  { case_id: "c5", staff_email: "stranger@other.zm", on_duty: true, alerted_at: at(6, 23, 30), outcome: "taken_by_other", decided_at: at(6, 23, 34) },
];

const report = summarize({ from, to, cases, updates, recipients, areas, departments, staff });

test("areas: nearest active area whose circle contains the point", () => {
  assert.equal(nearestArea(areas, -15.401, 28.356).id, "a1");
  assert.equal(nearestArea(areas, -15.411, 28.336).id, "a2");
  assert.equal(nearestArea(areas, -15.30, 28.20), null, "far from every area; the inactive one is ignored");
  assert.equal(nearestArea(areas, null, null), null);
  assert.equal(nearestArea(areas, 0, 0), null, "0,0 is a missing location, not a place");
  assert.ok(Math.abs(distanceKm(-15.4, 28.3, -15.5, 28.3) - 11.12) < 0.05);
});

test("areas: what staff set wins over the location", () => {
  assert.deepEqual(areaOfCase(cases[2], areas).source, "set");
  assert.equal(areaOfCase(cases[2], areas).area.name, "Kalingalinga");
  assert.equal(areaOfCase(cases[0], areas).source, "location");
  assert.equal(areaOfCase(cases[3], areas).area, null);
});

test("areas: checking what the console sends", () => {
  assert.ok(cleanArea({ name: "Mtendere", center_lat: "-15.40", center_lng: "28.355" }).data);
  assert.equal(cleanArea({ name: "Mtendere", center_lat: "-15.40", center_lng: "28.355" }).data.radius_km, 2);
  assert.ok(cleanArea({ name: "M", center_lat: -15, center_lng: 28 }).error);
  assert.ok(cleanArea({ name: "Mtendere", center_lat: 0, center_lng: 0 }).error);
  assert.ok(cleanArea({ name: "Mtendere", center_lat: -15, center_lng: 28, radius_km: 80 }).error);
  assert.ok(cleanArea({ name: "Mtendere", center_lat: -15, center_lng: 28, province: "Atlantis" }).error);
});

test("totals: received, taken, resolved and waiting", () => {
  const t = report.totals;
  assert.equal(t.received, 5);
  assert.equal(t.taken, 3, "c1, c3 and c5");
  assert.equal(t.resolved, 1);
  assert.equal(t.waiting, 2, "c2 and c4");
  assert.equal(t.emergencies, 2);
  assert.equal(t.taken_pct, 60);
  assert.equal(t.median_minutes_to_take, 6, "6, 30 and 4 minutes");
  assert.equal(t.median_hours_to_resolve, 26);
});

test("by department, with unrouted cases on their own line", () => {
  const vsu = report.by_department.find((d) => d.id === "d1");
  assert.equal(vsu.name, "Victim Support Unit");
  assert.equal(vsu.received, 4);
  assert.equal(vsu.taken, 3);
  const none = report.by_department.find((d) => d.id === null);
  assert.equal(none.received, 1);
  assert.equal(none.name, "Not routed to a department");
});

test("by area: Mtendere received 2 and took 1", () => {
  const m = report.by_area.find((a) => a.name === "Mtendere");
  assert.equal(m.received, 2);
  assert.equal(m.taken, 1);
  assert.equal(m.set_by_staff, 0);
  assert.equal(report.by_area.find((a) => a.name === "Kalingalinga").set_by_staff, 1);
  assert.equal(report.by_area.find((a) => a.id === null).received, 2, "c4 and c5 have no location");
  assert.equal(report.areas_known, 2);
});

test("by officer: cases held, alerts, misses and reasons", () => {
  const banda = report.by_officer.find((p) => p.name === "Officer Banda");
  assert.equal(banda.holding, 1);
  assert.equal(banda.resolved, 1);
  assert.equal(banda.alerted, 2);
  assert.equal(banda.missed, 2);
  assert.equal(banda.reasons_given, 1);
  assert.equal(banda.reasons_waiting, 1);
  const phiri = report.by_officer.find((p) => p.name === "Officer Phiri");
  assert.equal(phiri.holding, 2);
  assert.equal(phiri.claimed, 1);
  assert.equal(phiri.median_minutes_to_claim, 4);
  const phone = report.by_officer.find((p) => p.id === "u3");
  assert.equal(phone.name, "+260971000003", "phone-only staff are shown by their number");
  assert.equal(phone.alerted, 0, "off duty is never counted as alerted");
  assert.equal(phone.alerted_off_duty, 1);
  assert.ok(!report.by_officer.some((p) => p.id === "u9"), "super admins are listed only when they did something");
  const outside = report.by_officer.find((p) => p.id === null);
  assert.equal(outside.name, "Someone outside your team");
  assert.equal(outside.contact, null);
  assert.ok(!JSON.stringify(report).includes("stranger@other.zm"));
});

test("missed alerts and escalations", () => {
  assert.equal(report.missed_alerts.total, 2);
  assert.equal(report.missed_alerts.reasons_waiting, 1);
  assert.equal(report.missed_alerts.reasons.find((r) => r.code === "no_transport").count, 1);
  assert.deepEqual(report.escalations, { emergencies: 2, reached_level_1: 2, reached_level_2: 1, reached_level_3: 1 });
});

test("trend: one row per Lusaka day, late-night cases on the right day", () => {
  assert.equal(report.period.unit, "day");
  assert.equal(report.trend.length, 7);
  assert.equal(report.trend[0].start, "2026-11-30T22:00:00.000Z", "midnight in Lusaka");
  assert.deepEqual(report.trend.map((d) => d.received), [1, 1, 1, 0, 1, 1, 0]);
  assert.equal(report.trend[5].taken, 1, "23:30 on the 6th is the 6th, not the 7th");
  const long = summarize({ from: new Date("2026-09-01T00:00:00+02:00"), to, cases, areas });
  assert.equal(long.period.unit, "week");
  assert.equal(long.trend.reduce((n, w) => n + w.received, 0), 5);
  assert.equal(new Date(long.trend[1].start).getTime() - new Date(long.trend[0].start).getTime(), 7 * 24 * H);
});

test("period: days back, or from and to, never more than a year", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const p = periodFrom({ days: 7 }, now);
  assert.equal((p.to - p.from) / (24 * H), 7);
  assert.equal((periodFrom({}, now).to - periodFrom({}, now).from) / (24 * H), 30);
  assert.ok(periodFrom({ from: "2026-12-10", to: "2026-12-01" }, now).error);
  assert.ok(periodFrom({ from: "2024-01-01", to: "2026-12-01" }, now).error);
  assert.equal((periodFrom({ days: 9999 }, now).to - periodFrom({ days: 9999 }, now).from) / (24 * H), 366);
});
