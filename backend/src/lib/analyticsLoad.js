// Reads the records an administrator may see for a period and summarises them (lib/analytics.js).
// Used by the Analytics page and by the analytics assistant, so both always show the same numbers.
import { prisma, asSystem } from "../db.js";
import { caseDeptWhere, isSuper } from "./rbac.js";
import { summarize, MAX_CASES } from "./analytics.js";
import { areaOfCase } from "./areas.js";

// Reads what the caller may see and summarises it. A super admin sees every case and may narrow
// to one department ("none" for cases not routed yet). Anyone else sees what they see in the case
// list: their department's cases and cases not routed yet.
export async function loadReport(actor, { from, to, department_id, area_id } = {}) {
  const scope = isSuper(actor)
    ? (department_id === "none" ? { department_id: null } : department_id ? { department_id: String(department_id) } : {})
    : caseDeptWhere(actor);
  return asSystem(async () => {
    const [areas, departments] = await Promise.all([
      prisma.area.findMany({ orderBy: { name: "asc" } }),
      prisma.department.findMany({ select: { id: true, name: true } }),
    ]);
    let cases = await prisma.case.findMany({
      where: { AND: [scope, { created_date: { gte: from, lt: to } }] },
      select: {
        id: true, case_id: true, created_date: true, status: true, report_source: true, incident_type: true, risk_level: true,
        department_id: true, area_id: true, location_lat: true, location_lng: true, assigned_responder: true,
        acknowledged_at: true, resolved_at: true, escalation_level: true,
      },
      orderBy: { created_date: "asc" },
      take: MAX_CASES + 1,
    });
    const truncated = cases.length > MAX_CASES;
    if (truncated) cases = cases.slice(0, MAX_CASES);
    if (area_id) {
      cases = cases.filter((c) => {
        const a = areaOfCase(c, areas).area;
        return area_id === "none" ? !a : a?.id === area_id;
      });
    }
    const ids = cases.map((c) => c.id);
    const [updates, recipients, staff] = await Promise.all([
      ids.length ? prisma.caseUpdate.findMany({ where: { case_id: { in: ids }, update_type: "assignment" }, select: { case_id: true, new_value: true, created_date: true } }) : [],
      ids.length ? prisma.alertRecipient.findMany({ where: { case_id: { in: ids } }, select: { case_id: true, staff_email: true, on_duty: true, alerted_at: true, seen_at: true, outcome: true, decided_at: true, reason_code: true, reason_at: true } }) : [],
      prisma.user.findMany({
        where: isSuper(actor)
          ? { role: { in: ["super_admin", "admin", "responder"] }, deleted_at: null }
          : { role: { in: ["admin", "responder"] }, department_id: actor.department_id ?? "__none__", deleted_at: null },
        select: { id: true, email: true, login_phone: true, full_name: true, role: true, department_id: true },
        take: 2000,
      }),
    ]);
    // Alerts for these cases may have reached people the caller can't see (another department's
    // staff, or super admins). Count them only for people the caller may see.
    const visible = new Set(staff.map((s) => s.email));
    const roster = isSuper(actor) && department_id
      ? staff.filter((s) => (department_id === "none" ? !s.department_id : s.department_id === department_id))
      : staff;
    const report = summarize({ from, to, cases, updates, recipients: recipients.filter((r) => visible.has(r.staff_email)), areas, departments, staff, roster });
    return {
      ...report, truncated,
      scope: isSuper(actor) ? (department_id ? "department" : "all") : "department",
      filters: { department_id: department_id || null, area_id: area_id || null },
      areas: areas.map((a) => ({ id: a.id, name: a.name, district: a.district, is_active: a.is_active })),
      departments: isSuper(actor) ? departments : departments.filter((d) => d.id === actor.department_id),
    };
  });
}
