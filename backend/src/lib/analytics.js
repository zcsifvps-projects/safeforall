// Analytics for the console: how many cases came in, how many were taken and resolved, how fast,
// and by whom, broken down by department, area, officer, incident type and day or week.
//
// summarize() is a plain function of the records it is given, so it can be tested without a
// database and reused by the assistant that answers questions about these numbers.
// routes/analytics.js (loadReport) reads the records the caller may see and calls it.
//
// Words used in the report (also sent to the console as `definitions`):
//   received   cases created in the period
//   taken      someone took the case: acknowledged it, was assigned it, or claimed the alert
//   resolved   the case is now resolved or closed
//   waiting    still open and nobody has it
//   time to take     minutes from the case arriving to someone first taking it (median)
//   time to resolve  hours from the case arriving to it being resolved (median)
//   missed     an on-duty officer was alerted about an emergency and the claim deadline
//              passed without anyone taking it (lib/accountability.js)
import { areaOfCase } from "./areas.js";
import { REASONS, CLAIM_MINUTES } from "./reasons.js";
import { isPlaceholderEmail } from "./email.js";

const DAY = 24 * 60 * 60 * 1000;
const LUSAKA = 2 * 60 * 60 * 1000; // Zambia is UTC+2 all year; days and weeks start at local midnight
export const MAX_DAYS = 366;
export const MAX_CASES = 50000; // a period with more cases is cut short, and says so
const DONE = ["resolved", "closed"];

export const DEFINITIONS = {
  received: "Cases created in the period",
  taken: "Cases someone took: acknowledged, assigned, or claimed from an alert",
  resolved: "Cases now resolved or closed",
  waiting: "Still open and nobody has them",
  median_minutes_to_take: "Median minutes from a case arriving to someone first taking it",
  median_hours_to_resolve: "Median hours from a case arriving to it being resolved",
  missed: `Emergency alerts an on-duty officer received where the ${CLAIM_MINUTES}-minute deadline passed with nobody taking it`,
};

const time = (v) => { if (!v) return null; const d = v instanceof Date ? v : new Date(v); return Number.isNaN(d.getTime()) ? null : d; };
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (v, dp = 0) => (v == null ? null : Math.round(v * 10 ** dp) / 10 ** dp);
const pct = (n, of) => (of ? Math.round((n / of) * 100) : null);

// When someone first took each case: acknowledged_at, the first assignment to a person, or the
// first claimed alert, whichever came first.
function firstTaken(c, updates, claims) {
  const times = [time(c.acknowledged_at)];
  for (const u of updates) if (u.new_value) times.push(time(u.created_date));
  for (const r of claims) times.push(time(r.decided_at));
  const ok = times.filter((t) => t && t >= c.created_date);
  return ok.length ? new Date(Math.min(...ok.map((t) => t.getTime()))) : null;
}

function totals(list) {
  const taken = list.filter((c) => c.taken);
  const resolved = list.filter((c) => c.resolved);
  return {
    received: list.length,
    taken: taken.length,
    resolved: resolved.length,
    waiting: list.filter((c) => c.waiting).length,
    emergencies: list.filter((c) => c.emergency).length,
    taken_pct: pct(taken.length, list.length),
    resolved_pct: pct(resolved.length, list.length),
    median_minutes_to_take: round(median(list.filter((c) => c.takenAt).map((c) => (c.takenAt - c.created_date) / 60000)), 1),
    median_hours_to_resolve: round(median(list.filter((c) => c.resolvedAt).map((c) => (c.resolvedAt - c.created_date) / 3600000)), 1),
  };
}

function groupBy(list, keyOf) {
  const m = new Map();
  for (const c of list) {
    const k = keyOf(c);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  return m;
}

const dayStart = (d) => new Date(Math.floor((d.getTime() + LUSAKA) / DAY) * DAY - LUSAKA);
function bucketStart(d, unit) {
  const day = dayStart(d);
  if (unit === "day") return day;
  const weekday = (new Date(day.getTime() + LUSAKA).getUTCDay() + 6) % 7; // Monday = 0
  return new Date(day.getTime() - weekday * DAY);
}

// staff: people whose names may be shown. roster: people listed even with nothing in the period
// (defaults to staff, minus super admins).
export function summarize({ from, to, cases = [], updates = [], recipients = [], areas = [], departments = [], staff = [], roster }) {
  const updatesBy = groupBy(updates, (u) => u.case_id);
  const recipientsBy = groupBy(recipients, (r) => r.case_id);
  const deptName = new Map(departments.map((d) => [d.id, d.name]));

  const rows = cases.map((raw) => {
    const c = { ...raw, created_date: time(raw.created_date) };
    const rs = recipientsBy.get(c.id) || [];
    const takenAt = firstTaken(c, updatesBy.get(c.id) || [], rs.filter((r) => r.outcome === "claimed"));
    const resolved = DONE.includes(c.status);
    const { area, source } = areaOfCase(c, areas);
    return {
      ...c,
      takenAt,
      taken: !!takenAt || !!c.assigned_responder,
      resolved,
      resolvedAt: resolved ? time(c.resolved_at) : null,
      waiting: !resolved && c.status !== "failed" && !c.assigned_responder,
      emergency: c.report_source === "panic_alert",
      area, areaSource: source,
    };
  });

  const named = (map, label) => [...map.entries()].map(([key, list]) => ({ ...label(key), ...totals(list) }))
    .sort((a, b) => b.received - a.received || String(a.name).localeCompare(String(b.name)));

  const by_department = named(groupBy(rows, (c) => c.department_id || ""), (id) => ({ id: id || null, name: id ? deptName.get(id) || "Department removed" : "Not routed to a department" }));

  const areaRows = groupBy(rows, (c) => c.area?.id || "");
  const by_area = named(areaRows, (id) => {
    if (!id) return { id: null, name: "Area not known", district: null };
    const a = areas.find((x) => x.id === id);
    const list = areaRows.get(id);
    return { id, name: a.name, district: a.district || null, set_by_staff: list.filter((c) => c.areaSource === "set").length };
  });

  const by_incident_type = named(groupBy(rows, (c) => c.incident_type || "other"), (k) => ({ id: k, name: k }));

  // Received and taken per day (periods up to two months) or per week.
  const spanDays = (to - from) / DAY;
  const unit = spanDays <= 62 ? "day" : "week";
  const buckets = [];
  for (let b = bucketStart(from, unit); b < to; b = new Date(b.getTime() + (unit === "day" ? DAY : 7 * DAY))) buckets.push(b);
  const perBucket = groupBy(rows, (c) => bucketStart(c.created_date, unit).getTime());
  const trend = buckets.map((b) => {
    const list = perBucket.get(b.getTime()) || [];
    return { start: b.toISOString(), received: list.length, taken: list.filter((c) => c.taken).length, resolved: list.filter((c) => c.resolved).length };
  });

  // Officers: every staff member the caller may see, plus anyone else who held one of these cases.
  const people = new Map();
  const person = (email) => {
    if (!email) return null;
    const s = staff.find((x) => x.email === email);
    const key = s ? email : "__outside__"; // everyone the caller may not see is counted together
    if (!people.has(key)) {
      people.set(key, s ? {
        id: s.id, name: s.full_name || (isPlaceholderEmail(s.email) ? s.login_phone : s.email), contact: s ? (isPlaceholderEmail(s.email) ? s.login_phone || null : s.email) : email,
        role: s?.role || null, department: s?.department_id ? deptName.get(s.department_id) || null : null,
        holding: 0, resolved: 0, alerted: 0, alerted_off_duty: 0, claimed: 0, missed: 0, reasons_given: 0, reasons_waiting: 0, seen: 0, _claimMinutes: [],
      } : {
        // Someone the caller may not see by name (for example staff of another department).
        id: null, name: "Someone outside your team", contact: null, role: null, department: null,
        holding: 0, resolved: 0, alerted: 0, alerted_off_duty: 0, claimed: 0, missed: 0, reasons_given: 0, reasons_waiting: 0, seen: 0, _claimMinutes: [],
      });
    }
    return people.get(key);
  };
  for (const s of roster || staff) if (s.role !== "super_admin") person(s.email);
  for (const c of rows) {
    const p = person(c.assigned_responder);
    if (p) { p.holding += 1; if (c.resolved) p.resolved += 1; }
  }
  const missedReasons = Object.fromEntries(Object.keys(REASONS).map((k) => [k, 0]));
  let missedTotal = 0; let reasonsWaiting = 0;
  for (const r of recipients) {
    const p = person(r.staff_email);
    if (!r.on_duty) { p.alerted_off_duty += 1; continue; }
    p.alerted += 1;
    if (r.seen_at) p.seen += 1;
    if (r.outcome === "claimed") { p.claimed += 1; const at = time(r.decided_at); const al = time(r.alerted_at); if (at && al && at >= al) p._claimMinutes.push((at - al) / 60000); }
    if (r.outcome === "missed") {
      p.missed += 1; missedTotal += 1;
      if (r.reason_at) { p.reasons_given += 1; missedReasons[r.reason_code in missedReasons ? r.reason_code : "other"] += 1; }
      else { p.reasons_waiting += 1; reasonsWaiting += 1; }
    }
  }
  const by_officer = [...people.values()].map(({ _claimMinutes, ...p }) => ({ ...p, median_minutes_to_claim: round(median(_claimMinutes), 1) }))
    .sort((a, b) => b.holding + b.alerted - (a.holding + a.alerted) || a.name.localeCompare(b.name));

  const emergencies = rows.filter((c) => c.emergency);
  return {
    period: { from: from.toISOString(), to: to.toISOString(), unit },
    totals: totals(rows),
    escalations: {
      emergencies: emergencies.length,
      reached_level_1: emergencies.filter((c) => c.escalation_level >= 1).length,
      reached_level_2: emergencies.filter((c) => c.escalation_level >= 2).length,
      reached_level_3: emergencies.filter((c) => c.escalation_level >= 3).length,
    },
    missed_alerts: {
      total: missedTotal,
      reasons_waiting: reasonsWaiting,
      reasons: Object.entries(missedReasons).map(([code, count]) => ({ code, label: REASONS[code], count })),
    },
    by_department, by_area, by_officer, by_incident_type, trend,
    areas_known: areas.filter((a) => a.is_active !== false).length,
    claim_minutes: CLAIM_MINUTES,
    definitions: DEFINITIONS,
  };
}

// The period asked for: { from, to } as dates, or `days` back from now. Never more than MAX_DAYS.
export function periodFrom(body = {}, now = new Date()) {
  const to = time(body.to) || now;
  let from = time(body.from);
  if (!from) from = new Date(to.getTime() - Math.min(Math.max(parseInt(body.days, 10) || 30, 1), MAX_DAYS) * DAY);
  if (from >= to) return { error: "The start of the period must be before its end" };
  if (to - from > MAX_DAYS * DAY + DAY) return { error: `Choose a period of at most ${MAX_DAYS} days` };
  return { from, to };
}
